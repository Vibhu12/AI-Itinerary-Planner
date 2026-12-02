# AI quality, safety and operations model

## Non-negotiable answer rule

The AI can personalise the order of approved activities. It cannot invent an activity, price, availability, opening hour, booking condition or transport promise. If a provider or catalogue cannot confirm a fact, the customer sees an explicit *not confirmed* message or the deterministic fallback plan.

## Offline release gate

Run a fixed evaluation set before changing a model, prompt, catalogue or guardrail.

| Metric | Definition | Release target |
| --- | --- | --- |
| Schema validity | Valid JSON response with the expected plan structure | 100% |
| Groundedness | Suggested stop IDs exist in the approved catalogue or trusted provider result | 100% |
| Constraint adherence | City, party, pace, dates, day count and interests match the request | >=95% |
| Fallback correctness | Invalid, timed-out or unavailable AI output returns a safe deterministic plan | 100% |
| Refusal correctness | Requests for facts not in trusted data are labelled not confirmed | 100% |
| Diversity | Repeated requests are not unnecessarily identical when legitimate alternatives exist | Track; no hard gate |

## Live service indicators

| Signal | Why it matters | Initial alert / target |
| --- | --- | --- |
| p50 / p95 latency | Customer experience | p95 under 4 seconds, then fallback |
| 429 rate-limit ratio | Abuse or insufficient capacity | Alert above 2% for 15 minutes |
| 5xx / fallback ratio | Provider or integration health | Alert above 1% / 5% respectively |
| Queue depth and Lambda concurrency | Capacity pressure | Alert before reserved concurrency is saturated |
| Cache and in-flight-dedup rate | Cost and repeated-click protection | Track by endpoint version |
| Guardrail interventions | Prompt attack, PII or policy risk | Review spikes; never log raw sensitive text |
| Cost per successful plan | Unit economics | Budget alert by model and environment |

## Data handling

- Log only request IDs, latency, version identifiers, outcome labels and aggregate metrics.
- Do not log raw prompt text, booking data, maps keys or model responses by default.
- Keep DynamoDB rate-limit and idempotency records short-lived with TTL.
- Store provider credentials only in a server-side secret manager.

## Release workflow

1. Run the offline safety suite.
2. Deploy to a restricted staging endpoint with the same guardrail version and IAM policy as production.
3. Test expected success, invalid JSON, invented venue, provider timeout, duplicate request and rate-limit paths.
4. Roll out gradually; monitor quality and operations indicators.
5. Roll back the endpoint/model version if groundedness, fallback or error targets are missed.
