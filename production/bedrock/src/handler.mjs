import {BedrockRuntimeClient, ConverseCommand} from '@aws-sdk/client-bedrock-runtime';
import {DynamoDBClient, PutItemCommand, UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import {cities} from '../../../dist/catalog.mjs';
import {validPrefs} from '../../../dist/engine.mjs';
import {deterministicFallback, validateGroundedPlan} from '../../../dist/ai/grounding.mjs';

const bedrock = new BedrockRuntimeClient({});
const dynamo = new DynamoDBClient({});
const tableName = process.env.SAFETY_TABLE;
const modelId = process.env.BEDROCK_MODEL_ID;
const guardrailIdentifier = process.env.BEDROCK_GUARDRAIL_ID;
const guardrailVersion = process.env.BEDROCK_GUARDRAIL_VERSION;
const maxRequestsPerMinute = Number(process.env.MAX_REQUESTS_PER_MINUTE || 12);

const json = (statusCode, body) => ({
  statusCode,
  headers:{'content-type':'application/json', 'cache-control':'no-store'},
  body:JSON.stringify(body),
});

function plannerFacts(city) {
  return cities[city].places.map(place => ({id:place.id, name:place.name, type:place.type, area:place.area}));
}

function requestSubject(event) {
  // The HttpApi JWT authorizer supplies this claim. Anonymous production calls are rejected.
  return event.requestContext?.authorizer?.jwt?.claims?.sub || null;
}

async function enforceRateLimit(subject) {
  const now = Math.floor(Date.now() / 1000);
  const minute = Math.floor(now / 60);
  try {
    await dynamo.send(new UpdateItemCommand({
      TableName:tableName,
      Key:{pk:{S:`rate#${subject}`}, sk:{S:String(minute)}},
      UpdateExpression:'ADD #count :one SET expiresAt = :expiry',
      ConditionExpression:'attribute_not_exists(#count) OR #count < :limit',
      ExpressionAttributeNames:{'#count':'count'},
      ExpressionAttributeValues:{':one':{N:'1'}, ':limit':{N:String(maxRequestsPerMinute)}, ':expiry':{N:String(now + 120)}},
    }));
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') throw new Error('rate_limited');
    throw error;
  }
}

async function reserveIdempotency(subject, requestId) {
  const now = Math.floor(Date.now() / 1000);
  try {
    await dynamo.send(new PutItemCommand({
      TableName:tableName,
      Item:{pk:{S:`request#${subject}`}, sk:{S:requestId}, expiresAt:{N:String(now + 300)}},
      ConditionExpression:'attribute_not_exists(pk)',
    }));
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') throw new Error('duplicate_request');
    throw error;
  }
}

function parseModelJson(response) {
  const text = response.output?.message?.content?.find(block => block.text)?.text;
  if (!text) throw new Error('empty_model_response');
  return JSON.parse(text);
}

function emitInferenceTelemetry({response, startedAt, result}) {
  // Deliberately log operational numbers only: never the prompt, plan, booking
  // reference, customer identity or raw Guardrail trace.
  const usage = response?.usage || {};
  console.log(JSON.stringify({
    event:'planner_inference',
    result,
    model_id:modelId,
    input_tokens:usage.inputTokens ?? null,
    output_tokens:usage.outputTokens ?? null,
    total_tokens:usage.totalTokens ?? null,
    model_latency_ms:response?.metrics?.latencyMs ?? null,
    time_to_valid_plan_ms:Date.now() - startedAt,
    // Exact time-to-first-token needs a streaming endpoint (ConverseStream).
    // This non-streaming JSON endpoint instead measures the first safe plan.
    time_to_first_token_ms:null,
    guardrail_trace_present:Boolean(response?.trace?.guardrail),
  }));
}

function systemPrompt(preferences) {
  return [
    'You are a constrained itinerary ordering service.',
    'Return JSON only. Do not provide prices, availability, opening hours, travel guarantees, booking advice or facts outside the supplied catalogue.',
    'Use every preference exactly as supplied. Each day must contain exactly the required number of unique approved numeric place IDs.',
    `Required preference object: ${JSON.stringify(preferences)}`,
    `Approved destination facts: ${JSON.stringify(plannerFacts(preferences.city))}`,
    'Required JSON shape: {"plan":{"prefs":<the exact preference object>,"days":[[<placeId>]]}}.'
  ].join('\n');
}

export async function handler(event) {
  const startedAt = Date.now();
  const subject = requestSubject(event);
  if (!subject) return json(401, {error:'authentication_required'});
  if (!tableName || !modelId || !guardrailIdentifier || !guardrailVersion) {
    // Do not silently call a model when required production controls are absent.
    return json(503, {error:'planner_not_configured'});
  }

  let input;
  try { input = JSON.parse(event.body || '{}'); } catch { return json(400, {error:'invalid_json'}); }
  const {preferences, requestId} = input;
  if (!validPrefs(preferences) || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId || '')) {
    return json(400, {error:'invalid_request'});
  }

  try {
    await enforceRateLimit(subject);
    await reserveIdempotency(subject, requestId);
    const response = await bedrock.send(new ConverseCommand({
      modelId,
      system:[{text:systemPrompt(preferences)}],
      messages:[{role:'user', content:[{guardContent:{text:{text:JSON.stringify(preferences), qualifiers:['query']}}}]}],
      inferenceConfig:{maxTokens:700, temperature:0},
      guardrailConfig:{guardrailIdentifier, guardrailVersion, trace:'enabled'},
    }));
    const candidate = parseModelJson(response);
    const checked = validateGroundedPlan(candidate, preferences);
    if (!checked.ok) {
      emitInferenceTelemetry({response, startedAt, result:'fallback_invalid_model_plan'});
      const fallback = deterministicFallback(preferences, checked.reason);
      return json(200, fallback);
    }
    emitInferenceTelemetry({response, startedAt, result:'grounded_ai'});
    return json(200, {plan:checked.plan, trust:{
      mode:'grounded-ai', reason:'bedrock_guardrail_and_catalogue_validation',
      message:'AI ordering was validated against the approved destination catalogue. Check live provider details before booking.'
    }});
  } catch (error) {
    if (error.message === 'rate_limited') return json(429, {error:'rate_limited', retryAfterSeconds:60});
    if (error.message === 'duplicate_request') return json(409, {error:'duplicate_request'});
    // The public response does not reveal provider or guardrail internals.
    return json(200, deterministicFallback(preferences, 'planner_service_unavailable'));
  }
}
