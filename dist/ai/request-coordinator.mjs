// Browser-side protection for rapid repeat clicks and stale responses.
// It is deliberately not the production rate limiter: that belongs on the API.
export class RequestCoordinator {
  constructor({maxConcurrent = 2, timeoutMs = 4000, cacheTtlMs = 30000, maxCacheEntries = 200} = {}) {
    this.maxConcurrent = maxConcurrent;
    this.timeoutMs = timeoutMs;
    this.cacheTtlMs = cacheTtlMs;
    this.maxCacheEntries=maxCacheEntries;
    this.active = 0;
    this.queue = [];
    this.inFlight = new Map();
    this.cache = new Map();
  }

  run(key, task, onCacheStatus = () => {}, shouldCache = () => true) {
    const report = status => { try { onCacheStatus(status); } catch {} };
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) { report('hit'); return Promise.resolve(cached.value); }
    if (this.inFlight.has(key)) { report('coalesced'); return this.inFlight.get(key); }
    if(cached)this.cache.delete(key);
    report('miss');

    const promise = new Promise((resolve, reject) => {
      this.queue.push({key, task, resolve, reject,shouldCache});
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
      Promise.resolve().then(()=>job.task(controller.signal))
        .then(value => {
          if(job.shouldCache(value)){
            this.cache.set(job.key,{value,expiresAt:Date.now()+this.cacheTtlMs});
            for(const [key,record] of this.cache)if(record.expiresAt<=Date.now())this.cache.delete(key);
            while(this.cache.size>this.maxCacheEntries)this.cache.delete(this.cache.keys().next().value);
          }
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
