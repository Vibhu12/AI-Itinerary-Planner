# Production AI planner service

This reference service adds controls that cannot be achieved in browser-only code.

## Controls applied in the handler

- **JWT identity required:** anonymous calls are refused before any model request.
- **DynamoDB rate limit:** each authenticated user gets at most 12 requests per rolling minute bucket.
- **Idempotency reservation:** a repeated request ID is refused, preventing duplicate expensive model calls caused by retries or double-clicks.
- **Reserved Lambda concurrency:** the stack caps the service at 20 simultaneous executions, protecting spend and downstream capacity.
- **Mandatory Bedrock Guardrail configuration:** the handler returns `503` rather than calling a model without a configured guardrail.
- **Temperature 0 + strict JSON request:** reduces output variability; it does not replace validation.
- **Catalogue validation after the model:** invented places, malformed plans and changed traveller constraints are rejected and replaced with the deterministic plan.
- **Safe fallback:** provider or parsing failures return the validated catalogue plan without exposing internal error details.
- **No persistent prompt, traveller profile or model response storage:** DynamoDB stores only short-lived rate and idempotency records.

## Before deployment

1. Put this function behind an HttpApi JWT authorizer (for example Cognito) and configure CORS to the exact planner domain.
2. Create and version a Bedrock Guardrail for prompt attacks, denied topics, PII and contextual grounding. Enforce its identifier in IAM as well as in application configuration.
3. Restrict `bedrock:InvokeModel` to the approved inference profile/model ARN rather than `*`.
4. Add AWS WAF rate-based rules in front of the API and CloudWatch alarms for 429s, 5xxs, latency, concurrency and cost.
5. Keep all provider keys and booking credentials in Secrets Manager; never add them to the website or this repository.

The public demo remains deterministic until `planner-api-endpoint` is configured at deployment time.
