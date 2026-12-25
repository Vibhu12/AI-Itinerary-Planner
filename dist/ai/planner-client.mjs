import {RequestCoordinator} from './request-coordinator.mjs';
import {deterministicFallback, validateGroundedPlan} from './grounding.mjs';
import {scorePlan, recordPlannerMetric} from './planner-metrics.mjs';

const coordinator = new RequestCoordinator({maxConcurrent:2, timeoutMs:25000, cacheTtlMs:30000,maxCacheEntries:200});
const canonical = p => ({city:p.city,days:p.days,group:p.group,pace:p.pace,date:p.date,interests:[...new Set(p.interests)].sort()});
const requestKey = (endpoint,scope,p) => JSON.stringify([endpoint,scope,canonical(p)]);
const count = n => Number.isFinite(n)&&n>=0?n:null;

// authToken must come from an authorised in-memory sign-in flow; never put it in
// a URL, storage, cache key, log or return value. Until configured, the public demo stays local.
// The local server streams status only, never unvalidated model text.
async function readLocalProgress(response,onProgress){
  if(!response.headers.get('content-type')?.includes('application/x-ndjson'))return response.json();
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='',total=0,payload;
  function line(raw){if(!raw.trim())return;const event=JSON.parse(raw);
    if(event.type==='progress'&&typeof event.stage==='string')onProgress?.(event.stage);
    else if(event.type==='result'&&!payload)payload=event.payload;
  }
  try{while(true){const part=await reader.read();if(part.done)break;
    total+=part.value.byteLength;if(total>262144)throw Error('oversize_progress');
    buffer+=decoder.decode(part.value,{stream:true});
    let i;while((i=buffer.indexOf('\n'))>=0){line(buffer.slice(0,i));buffer=buffer.slice(i+1);}
  }
  buffer+=decoder.decode();line(buffer);if(!payload)throw Error('missing_validated_result');return payload;
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function executePlan({endpoint, preferences, onCacheStatus,authToken,cacheScope,onProgress}) {
  if (!endpoint) return deterministicFallback(preferences);
  const call = async signal => {
    const response = await fetch(endpoint, {
      method:'POST', signal, credentials:'omit',
      headers:{'content-type':'application/json',...(endpoint==='/api/itinerary'?{accept:'application/x-ndjson'}:{}),...(authToken?{authorization:'Bearer '+authToken}:{})},
      body:JSON.stringify({preferences:canonical(preferences),requestId:crypto.randomUUID()}),
    });
    if (!response.ok) throw new Error('planner_api_unavailable');
    const payload=endpoint==='/api/itinerary'?await readLocalProgress(response,onProgress):await response.json();
    const checked=validateGroundedPlan(payload,preferences);
    if(!checked.ok)return {...deterministicFallback(preferences,checked.reason),metrics:payload.metrics};
    // Do not relabel an API's valid deterministic fallback as an LLM response.
    if(payload.trust?.mode!=='grounded-ai')return {...deterministicFallback(preferences,payload.metrics?.reason==='rule_quality_ceiling'?'rule_quality_ceiling':'backend_fallback'),metrics:payload.metrics};
    return {plan:checked.plan,trust:{mode:'grounded-ai',reason:'validated_against_catalogue',
      message:'Model itinerary passed catalogue validation. Check provider and venue details.'},metrics:payload.metrics};
  };
  try{
    if(endpoint==='/api/itinerary'){
      onCacheStatus('server_managed');
      return await call(AbortSignal.timeout(250000));
    }
    if(authToken&&!cacheScope){
      onCacheStatus('not_applicable');
      return await call(AbortSignal.timeout(25000));
    }
    return await coordinator.run(requestKey(endpoint,cacheScope??'public',preferences),call,onCacheStatus,
      value=>value.trust.mode==='grounded-ai');
  }catch(error){
    return deterministicFallback(preferences,error?.name==='AbortError'||error?.name==='TimeoutError'?'request_timeout':'planner_api_unavailable');
  }
}
export async function requestSafePlan({endpoint,preferences,onMetric,authToken,cacheScope,onProgress}){
  const started=performance.now();
  let cacheStatus=endpoint?'unknown':'not_applicable',result;
  try {
    result=await executePlan({endpoint,preferences,authToken,cacheScope,onProgress,onCacheStatus:s=>{cacheStatus=s;}});
    // Return a copy because UI stop swapping must not mutate a cached plan.
    const {metrics:_private,...safe}=result;
    return structuredClone(safe);
  }finally{
    const latency=performance.now()-started;
    try{
      const avoided=!endpoint||cacheStatus==='hit'||cacheStatus==='coalesced';
      const m=result?.metrics;
      const event={event:'planner_request',latency_ms:latency,cache_status:cacheStatus==='server_managed'?(m?.cache_status??'unknown'):cacheStatus,outcome:result?.trust?.mode??'error',
        input_tokens:avoided?0:count(m?.input_tokens),output_tokens:avoided?0:count(m?.output_tokens),
        total_tokens:avoided?0:count(m?.total_tokens),inference_cost_usd:avoided?0:count(m?.inference_cost_usd),
        first_text_chunk_ms:avoided?null:count(m?.first_text_chunk_ms),
        quality:result?.plan?scorePlan(result.plan,preferences):null};
      recordPlannerMetric(event);
      if(typeof onMetric==='function')onMetric(structuredClone(event));
    }catch{}
  }
}
