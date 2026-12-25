# Hybrid guarded itinerary service — local staging handoff

This implementation uses Bedrock ConverseStream to suggest a compact itinerary
of catalogue IDs. The app builds its own deterministic baseline, retrieves the
bounded destination catalogue, asks the model for IDs only, and validates the
result against the original preferences. A candidate is accepted only if all
hard checks pass and its weighted quality components are not worse than the
baseline. A tie is labelled quality parity and is not evidence of improvement.
The seven-day Udaipur demonstration catalogue is in shared runtime code; Indian
departure/package data remains test-only. The public site is unchanged.

## Safety and cost controls
- The backend requires a verified API Gateway JWT subject, versioned Bedrock
  Guardrail and configured model. Rate limiting and request-ID idempotency are
  DynamoDB-backed. The staging SAM template configures JWT authorization, exact
  origin CORS, restricted inference resource ARNs and reserved concurrency.
- Streaming content is buffered privately. Invalid JSON, additional keys,
  invented IDs, duplicates, incomplete/blocked outputs and inferior quality
  trigger the deterministic fallback. No unvalidated text reaches the browser.
- The SDK uses its default credential provider chain with one attempt, an abort
  deadline and a 320-output-token cap. No secrets are accepted in query strings,
  browser storage or code. No public endpoint is enabled by these changes.
- A response cache uses the canonical preferences, endpoint and explicit session
  scope. Warm hits and in-flight coalescing avoid duplicate model calls; failed
  or fallback results are not cached. The user may keep the baseline on failures.
  Authenticated clients without a cache scope bypass caching. Browser callers
  must supply a validated sign-in token through an approved in-memory flow;
  the existing public UI does not yet have that OIDC flow.
- Metrics include provider attempts, usage, first visible text-chunk time, model
  latency, validated result latency, candidate rejection and quality. AWS's
  server-side TTFT is separate from observed client/SDK first-chunk time.
- Estimated inference charges require verified model/region-specific input,
  output and cache rates and correct inclusive/exclusive accounting. Unknown
  usage/rates produce null, never zero. No model-side prompt cache is enabled.
  No AWS invoice or Guardrails/Lambda/DynamoDB charges are inferred.

## Local regression
At repository root:
  npm run check
  npm run test:benchmark
  npm run test:india
  npm run test:hybrid

The hybrid default is a SIMULATED streaming transport with a 5ms delay; token
and tariff fixtures are artificial. It must not be used as real LLM evidence.
The live benchmark measures direct Bedrock calls through the actual hybrid core
and a local client adapter, not deployed API Gateway or browser-rendering time.

## Real Bedrock benchmark (do not publish)
1. Use a company/user-authorized AWS account and a role or SSO/profile authorised
   for the selected streaming model/inference profile and versioned Guardrail.
   Do not share keys in chat. Confirm regional model access and prices.
2. Install SDK dependencies using the package registry in the controlled
   environment: npm install --prefix production/bedrock.
3. Supply AWS_REGION, BEDROCK_MODEL_ID, BEDROCK_GUARDRAIL_ID, BEDROCK_GUARDRAIL_VERSION,
   BEDROCK_INPUT_TOKEN_ACCOUNTING (inclusive/exclusive) and verified
   BEDROCK_PRICE_INPUT_PER_M, BEDROCK_PRICE_OUTPUT_PER_M,
   BEDROCK_PRICE_CACHE_READ_PER_M, BEDROCK_PRICE_CACHE_WRITE_PER_M (USD/million).
   Credentials come from the AWS SDK's standard credential provider chain.
4. Set RUN_LIVE_BEDROCK=1 and BENCHMARK_COLD_REQUESTS=6 (1–12 allowed).
   Run npm run test:bedrock:live. The script starts with the seven-day family
   example, then evaluates limited distinct requests and repeat-cache requests.
   It stops early after a failed/incomplete-quality result or missing
   usage. This is a real paid inference test; don't run thousands of requests
   without a separate budget. All-in cost needs actual AWS billing data.

## Deployable source staging (no deployment in this task)
Run node production/bedrock/stage.mjs to create the generated build directory.
The SAM template uses the staged self-contained source, not imports outside the
Lambda package. Before deploying a separate staging environment, verify SAM
validation, dependency installation, guardrail permissions, authenticated client,
cloud IAM policy, region/model access, budget alerts, CORS, and deployment
approval. There is no live pricing or accommodation search, vector database or
multi-agent workflow in this implementation. Free-text constraint extraction
and arbitrary natural-language requests are not enabled; current inputs are
structured destination, day count, group, pace, interests and date.
