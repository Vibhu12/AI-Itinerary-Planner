import {createBedrockTransport} from './bedrock-transport.mjs';
import {createHybridPlanner,pricingConfig} from './hybrid-planner.mjs';
import {DynamoDBClient, PutItemCommand, UpdateItemCommand} from '@aws-sdk/client-dynamodb';
import {validPrefs} from '../../../dist/engine.mjs';
import {deterministicFallback} from '../../../dist/ai/grounding.mjs';

const invokeStream = createBedrockTransport();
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
  if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400,{error:'invalid_request'});
  const {preferences, requestId} = input;
  if (!validPrefs(preferences) || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId || '')) {
    return json(400, {error:'invalid_request'});
  }

  try {
    await enforceRateLimit(subject);
    await reserveIdempotency(subject, requestId);
    const plan = createHybridPlanner({invokeStream,modelId,guardrailIdentifier,guardrailVersion,pricing:pricingConfig(),timeoutMs:20000});
    const result = await plan(preferences);
    // Safe telemetry only: never log raw prompts, responses, identity or booking details.
    console.log(JSON.stringify({...result.metrics,handler_latency_ms:Date.now()-startedAt}));
    return json(200,result);
  } catch (error) {
    if (error.message === 'rate_limited') return json(429,{error:'rate_limited',retryAfterSeconds:60});
    if (error.message === 'duplicate_request') return json(409,{error:'duplicate_request'});
    return json(200,deterministicFallback(preferences,'planner_service_unavailable'));
  }
}
