# Local hybrid itinerary planner (Ollama + rules, no AWS)
This development-only deployment uses the existing catalogue, preference schema, deterministic planner, and hybrid quality gate. Bedrock remains an optional independent adapter in the full project. No cloud credentials or public publishing are required.

## Start with Docker
Install Docker Engine/Desktop and Docker Compose v2 on the host. Run from the project root:
```sh
docker compose -f compose.local.yml up -d ollama
docker compose -f compose.local.yml exec ollama ollama pull qwen3:4b-instruct-2507-q4_K_M
docker compose -f compose.local.yml up -d --build planner
curl http://127.0.0.1:8080/health
```
The model is a small Qwen3 4B instruction-tuned, Q4_K_M quantized model. The one-time download requires internet; runtime inference is local. CPU is the default, performance depends on available RAM/CPU; GPU acceleration requires host-specific configuration. The model tag is fixed; for reproducibility additionally set OLLAMA_IMAGE to an approved pinned image digest and record the model digest from Ollama. The compose image has not been built or executed in the supplied environment.

The planner binds only to the host's loopback on port 8080. Ollama is not exposed to the host network. Do not expose this unauthenticated developer API to the internet. Models and anonymous rolling metrics are stored in Docker volumes. The original site's UI remains unchanged outside the local preview. The downloaded API-only checkpoint includes the original text-based UI files but not the repository's image assets; the original complete repo is needed for a faithful UI. Indian route benchmarking uses the destination catalogue via the API, not Indian holiday inventory or live booking.

## Benchmark after setup
On the host, install Node.js 22+ or use the planner container with the full repository mounted. From the project root:
```sh
docker compose -f compose.local.yml restart planner
node tests/local-ollama-live-benchmark.mjs > live-benchmark.json
curl http://127.0.0.1:8080/api/metrics
```
Restart clears the in-memory itinerary cache, not persisted metrics. Wait until /health returns ready before starting. The live script defaults to 6 distinct seven-day Udaipur itinerary requests, 6 exact repeats and 3 date-only changes. Invalid model fallback is not cached; repeat misses correctly count as model requests. A downloaded but unloaded model may make the first request slower. For 100 requests set BENCHMARK_COLD_REQUESTS=40. The script records every request, model ID, quality, tokens and time. A small sample is diagnostic only. The final itinerary returns only after validation; the model first text chunk is not the first visible UI token.

```sh
node tests/local-ollama-http-test.mjs
```
The latter tests real localhost HTTP and NDJSON transport with a fixture, not model inference.

## Metrics
- p95 overall, uncached, cached latency: linearly interpolated 95th percentile of API request handling, milliseconds.
- First text chunk: elapsed time from inference request start to the first nonempty model content. Decode throughput = actual reported eval_count / eval_duration.
- Tokens: Ollama final prompt_eval_count and eval_count, sum of both; unknown usage is null, never fabricated. Cache hits/coalesced followers add zero new calls/tokens. Provider prompt-cache counters are separately null if not exposed.
- Exact itinerary cache: TTL 10 min, capacity 200, one active inference and at most two outstanding planner requests. Identical requests coalesce; changed global preferences produce a miss. Baseline caches only validated model plans with known token usage. Optimized mode can reuse date-only changes in the static catalogue and caches deterministic ceiling-quality plans as well. No semantic cache.
- Quality: deterministic 0–100 proxy using schema (25%), catalogue grounding (25%), preference adherence (25%), interest coverage (15%), area cohesion (10%). Unavailable interest-fit component is omitted and weights normalized. No component may regress against rules baseline; otherwise rules fallback. This does not measure factual freshness, booking accuracy or human satisfaction. The local path has schema/grounding checks, not Bedrock managed content filters.
- External token API fee = 0 for locally served weights. Actual total cost unknown; optional estimated active compute cost = configured server USD/hour × uncached planner elapsed milliseconds / 3,600,000. Set LOCAL_COMPUTE_USD_PER_HOUR in your shell before starting compose. It excludes idle compute, capital costs, electricity unless included in your hourly rate, network, and separate APIs; never claim actual all-in cost from this estimate. Cache hits have zero incremental model compute allocation, not zero total system cost.
- GET /api/metrics exposes last 1,000 request records in aggregate, stored in /data/metrics.json without prompts, plans, user preferences or IDs. Metrics persist on the local host; no external telemetry. The live benchmark summary is scoped to its own requests only.

## Stop
```sh
docker compose -f compose.local.yml down
```
This preserves the model and metric volumes. Do not use down -v unless you explicitly want to delete them.

## Latency optimization experiment — staged, not published
`OPTIMIZATION_MODE=baseline` preserves the original full-catalogue prompt, exact-preference cache, and model invocation for every unique request. `optimized` uses compact structured catalogue fields, an objective-ceiling rule route (skip inference when all scored components achieve 100), date-only reuse for the **static** catalogue with full validation and no imported availability assumptions, and an NDJSON progress stream of trusted status messages only. Stop replacements use the rule engine to change one stop and validate the whole itinerary. Global preference changes are replanned. Both modes use the same quantized model; no quantization speedup is claimed. Warmup is a separate host action with separate elapsed/load time; a failed preload does not establish a warmed model.

Run the 100-request paired integration fixture:
```sh
npm run test:optimization
```
This deliberately returns a simulated model output matching the rules baseline; its tokens are artificial. Prompt UTF-8 byte length and HTTP timings are actually measured, but bytes are not tokenizer counts. The fixture demonstrates control flow, not generative value.

For real before/after testing, after starting Ollama and downloading Qwen, use the **same host, model and workload**. Stop the loaded model before each mode if you want baseline-cold vs optimized-preloaded. Set the same BENCHMARK_COLD_REQUESTS (2–40, default 6) and LOCAL_COMPUTE_USD_PER_HOUR for both. The workload is distinct profiles, exact repeats, and date-only changes.

```sh
docker compose -f compose.local.yml exec ollama ollama stop qwen3:4b-instruct-2507-q4_K_M
OPTIMIZATION_MODE=baseline MODEL_WARMUP=0 docker compose -f compose.local.yml up -d --build --force-recreate planner
# Wait until curl http://127.0.0.1:8080/health returns ready.
BENCHMARK_COLD_REQUESTS=40 node tests/local-ollama-live-benchmark.mjs > baseline-live.json

docker compose -f compose.local.yml exec ollama ollama stop qwen3:4b-instruct-2507-q4_K_M
OPTIMIZATION_MODE=optimized MODEL_WARMUP=1 docker compose -f compose.local.yml up -d --build --force-recreate planner
# Wait until /health reports ready and inspect warmup.status.
BENCHMARK_COLD_REQUESTS=40 node tests/local-ollama-live-benchmark.mjs > optimized-live.json
node tests/compare-live-results.mjs baseline-live.json optimized-live.json
```
PowerShell: set `$env:OPTIMIZATION_MODE="baseline"`, `$env:MODEL_WARMUP="0"` and `$env:BENCHMARK_COLD_REQUESTS="40"` before their respective commands (switch to optimized/1 for the second). Repeat both modes with warmup enabled to isolate request-path optimizations from model loading. The benchmark records model load/decode latency and actual provider token counters. P95 first progress emission is server-side status emission, not model TTFT or measured browser paint. Complete live runs may take many minutes on CPU. Never publish fixture latency as live latency.
