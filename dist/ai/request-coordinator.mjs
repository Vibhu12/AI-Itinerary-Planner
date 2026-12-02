// Browser-side protection for rapid repeat clicks and stale responses.
// It is deliberately not the production rate limiter: that belongs on the API.
export class RequestCoordinator {
  constructor({maxConcurrent = 2, timeoutMs = 4000, cacheTtlMs = 30000} = {}) {
    this.maxConcurrent = maxConcurrent;
    this.timeoutMs = timeoutMs;
    this.cacheTtlMs = cacheTtlMs;
    this.active = 0;
    this.queue = [];
    this.inFlight = new Map();
    this.cache = new Map();
  }

  run(key, task) {
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
    if (this.inFlight.has(key)) return this.inFlight.get(key);

    const promise = new Promise((resolve, reject) => {
      this.queue.push({key, task, resolve, reject});
      this.#drain();
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  #drain() {
    while (this.active < this.maxConcurrent && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      Promise.resolve(job.task(controller.signal))
        .then(value => {
          this.cache.set(job.key, {value, expiresAt: Date.now() + this.cacheTtlMs});
          job.resolve(value);
        })
        .catch(job.reject)
        .finally(() => {
          clearTimeout(timer);
          this.active--;
          this.#drain();
        });
    }
  }
}
