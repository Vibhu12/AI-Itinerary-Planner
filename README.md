# AI Itinerary Planner

An AI-powered holiday-planning prototype for airline flight-and-hotel packages. It turns a selected package into a practical, editable day-by-day itinerary, while surfacing activities and add-ons that can increase ancillary revenue.

**Live demo:** https://itinerary-fieldnotes.vibhusw708.chatgpt.site/

**Product case study:** https://vibhanshu-portfolio.vibhusw708.chatgpt.site/fieldnotes-holidays

## What it demonstrates

- Package discovery for curated flight + hotel holidays
- Day-by-day itinerary generation from destination, stay length, party type and preferences
- Hotel, activity and dining suggestions with an editable trip plan
- Add-on selection and an illustrative package-cost estimate
- Map-aware itinerary stops, with a useful no-key preview and external map links
- Browser-local save state and text export for the generated itinerary

## Product rationale

The concept addresses the gap between completing a holiday booking and planning what to do once there. It is designed to improve traveller confidence and engagement while creating a natural point to recommend high-margin experiences, transfers and other ancillaries.

The current prototype uses a curated catalogue and deterministic planning rules so that the flow is demonstrable without external booking credentials or production APIs. All inventory, prices and hotel examples are illustrative.

## Architecture

This is a buildless static web application; serve the `dist/` folder over HTTP.

| Area | Main files |
| --- | --- |
| Package context | `packages.mjs`, `search.mjs` |
| Destination catalogue | `catalog.mjs`, `map-locations.mjs` |
| Itinerary engine | `engine.mjs`, `extras.mjs`, `itinerary-state.mjs` |
| Experience and map UI | `app.mjs`, `trip-map.mjs`, `index.html`, `itinerary.html` |
| Styling | `styles.css`, `holidays.css`, `itinerary.css` |

## Run locally

```bash
cd dist
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Maps

The prototype remains useful without a Google Maps key. To enable live Google Maps and Places results, configure a billing-enabled, browser-restricted key for the Maps JavaScript API and Places API (New) in the two map meta tags in `dist/itinerary.html`. Never commit API keys.

## AI safety and evaluation

The public site starts in deterministic catalogue mode. If a production AI endpoint is configured, its candidate plan is accepted only after it passes the same schema, catalogue and traveller-constraint checks as the local planner. Invalid, unavailable or slow AI responses fall back to the deterministic plan.

Run the safety checks with:

```bash
npm run check
```

The suite checks catalogue grounding, invented-stop rejection, traveller-constraint rejection, fallback safety, duplicate-request coalescing and the browser concurrency limit.

## Enhancements: AI stack, evaluation and efficient edits

### Current live prototype — what is and is not used

The public site is intentionally a **grounded deterministic planner**, not a live generative-AI service. This is important for an honest portfolio claim:

| Capability | Current implementation |
| --- | --- |
| LLM | None in the public site. The plan is created from deterministic rules and a curated catalogue. |
| Embeddings / vector database | None. A three-destination, approved catalogue does not need semantic retrieval. |
| Quantization | None. No local model is shipped or quantized. |
| Search | Exact destination and preference filtering over the curated catalogue; it is not keyword, semantic or hybrid search. |
| Tokens and model latency | Zero model tokens in deterministic mode; no model call is made. |

The separate AWS reference accepts a model ID through `BEDROCK_MODEL_ID`, rather than claiming a particular model is live. It uses Bedrock `Converse` with `temperature: 0`, a 700-token maximum output and mandatory Bedrock Guardrail configuration. Model selection must be evaluated for quality, cost and regional availability before deployment.

### Guardrails and evaluation already implemented

1. **Input validation:** only a valid city, duration, party and preference set can enter planning.
2. **Grounded output validation:** an AI candidate must match the exact traveller preferences and contain only approved catalogue place IDs. Unknown stops, duplicate/invalid structure and changed constraints are rejected.
3. **Safe fallback:** invalid, slow or unavailable AI returns a labelled deterministic plan.
4. **Request protection:** when a production endpoint is configured, identical in-flight requests are coalesced; the browser applies a two-request concurrency ceiling and a 30-second exact-request cache; stale responses cannot overwrite a newer edit. The deterministic public demo makes no network request to protect.
5. **Backend controls in the reference:** JWT identity, per-user rate limit, idempotency reservation, Lambda reserved concurrency, a mandatory Bedrock Guardrail, no secrets in the browser, and redacted public errors.

`npm run check` exercises the catalogue-grounding, invented-stop rejection, changed-preference rejection, fallback, duplicate-request and concurrency behaviours. The original deterministic planning engine was also tested across 3,456 synthetic combinations; this is logic coverage, not a claim of live customer-model evaluation.

### Token, latency and quality measurement

When the Bedrock service is activated, it records structured, non-PII telemetry for `input_tokens`, `output_tokens`, `total_tokens`, provider `model_latency_ms`, `time_to_valid_plan_ms`, outcome and whether a guardrail trace was present. No prompt, itinerary, booking reference or customer identity is logged.

- **Tokens/query:** use the Bedrock response `usage.inputTokens + usage.outputTokens` (and retain `totalTokens` for reconciliation).
- **First safe answer:** this JSON API measures `time_to_valid_plan_ms`: request start to a fully validated itinerary. Exact time-to-first-token requires a streaming `ConverseStream` endpoint; it is intentionally not reported by the current non-streaming JSON endpoint.
- **Quality dashboard:** track schema validity (target 100%), catalogue grounding (100%), constraint adherence (at least 95%), fallback rate, p50/p95 latency, 429 rate, 5xx rate, guardrail interventions, cache-hit rate and cost per accepted plan.

### Avoiding a full re-run after an edit

When a production endpoint is configured, an identical request uses the 30-second cache; preference order is normalised, so reordered interests map to the same cache key. The current deterministic demo makes no network call, and a changed preference is intentionally treated as a new safe plan because the compact catalogue makes a full rule run cheap.

At production scale, the recommended edit path is:

1. Cache stable context separately: selected package, authorised booking context, approved place candidates and route facts.
2. Compare old and new preferences. Reuse the stable context; re-plan only affected days for a small change such as one new interest or a restaurant swap.
3. Key server caches by catalogue version, model/prompt version and the normalised preference hash so outdated inventory or prompt changes never reuse an unsafe answer.
4. Run the same full grounding validation after a partial update. If a change affects dates, party, destination or availability, discard the partial result and generate a new plan.

If the product grows to thousands of places, guides and supplier documents, add hybrid retrieval: metadata/geo/time filters first, then keyword BM25 and vector similarity, followed by reranking. A suitable AWS option is Amazon Titan Text Embeddings V2 plus OpenSearch Serverless or Aurora PostgreSQL with `pgvector`; embeddings should retrieve evidence, never be treated as proof of live price or availability.

## Production direction

The intended production evolution uses the guarded AWS Bedrock reference in [`production/bedrock`](production/bedrock): package and inventory APIs, a governed itinerary/orchestration service, preference and event data, observability, evaluation, and secure key management. The repository intentionally contains only the safe-to-share front-end prototype; no booking, inventory, customer or credential data is included.

### Optional local open-weight LLM deployment
Run the same rule-based/LLM hybrid with local Docker + Ollama (Qwen3 4B Q4), without AWS credentials. See [local setup and measurement guide](production/local/README.md). This is a private development server; the published demo and Bedrock option are unchanged. The live benchmark is separate from simulated HTTP transport tests.
