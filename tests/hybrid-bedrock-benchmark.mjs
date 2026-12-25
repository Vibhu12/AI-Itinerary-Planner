// The default uses a deliberately simulated streaming transport. --live is an
// explicit opt-in and calls real Bedrock directly through the same hybrid core.
// No website publish, Lambda deploy, additional services, or live booking calls.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createHybridPlanner,estimateCost,pricingConfig} from '../production/bedrock/src/hybrid-planner.mjs';
import {requestSafePlan} from '../dist/ai/planner-client.mjs';
import {scorePlan,summarizePlannerMetrics,percentile} from '../dist/ai/planner-metrics.mjs';
import {generate,validPlan,validPrefs} from '../dist/engine.mjs';
import {validateGroundedPlan} from '../dist/ai/grounding.mjs';
import {cities} from '../dist/catalog.mjs';

const live=process.argv.includes('--live');
const example={city:'udaipur',days:7,group:'family',pace:'balanced',interests:['culture','food','outdoors'],date:'2027-02-09'};
assert.ok(validPrefs(example));assert.equal(cities.udaipur.places.length,35);
const stubUsage={inputTokens:1200,outputTokens:66,totalTokens:1266,cacheReadInputTokens:0,cacheWriteInputTokens:0};
const fixturePricing={accounting:'exclusive',rates:{uncachedInput:3,output:15,cacheRead:0,cacheWrite:0}};
const mockConfig={modelId:'mock-not-a-bedrock-model',guardrailIdentifier:'mock-guardrail',guardrailVersion:'1',pricing:fixturePricing};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const fromRequest=req=>JSON.parse(req.messages[0].content[0].guardContent.text.text);
function mockedStream(kind='valid',delay=0){
  return async(req,signal)=>{
    assert.ok(signal instanceof AbortSignal);
    const f=fromRequest(req);
    assert.equal(f.constraints.days,7);assert.equal(f.approvedPlaces.length,35);
    if(kind==='error')throw Error('provider_unavailable');
    const output={days:structuredClone(f.baselineDays)};
    // Rotate the days to simulate a different valid arrangement with equal score.
    if(kind==='valid')output.days.push(output.days.shift());
    if(kind==='hallucination')output.days[0][0]=99999;
    if(kind==='duplicate')output.days[0][1]=output.days[0][0];
    if(kind==='wrong_length')output.days.pop();
    if(kind==='extra_key')output.untrusted='unexpected';
    if(kind==='regression')[output.days[0][0],output.days[1][0]]=[output.days[1][0],output.days[0][0]];
    const body=kind==='invalid_json'?'not json':JSON.stringify(output);
    return {stream:(async function*(){
      if(delay)await wait(delay);
      if(kind==='guardrail'){yield {messageStop:{stopReason:'guardrail_intervened'}};}
      else{
        yield {contentBlockDelta:{delta:{text:body.slice(0,12)}}};
        if(kind==='stream_error')throw Error('network_disconnect');
        yield {contentBlockDelta:{delta:{text:body.slice(12)}}};
        yield {messageStop:{stopReason:kind==='incomplete'?'max_tokens':'end_turn'}};
      }
      if(kind!=='no_usage')yield {metadata:{usage:stubUsage,metrics:{latencyMs:delay}}};
    })()};
  };
}
const tests={};
if(!live){
  const cases={valid:'grounded-ai',hallucination:'grounded-fallback',duplicate:'grounded-fallback',wrong_length:'grounded-fallback',
    extra_key:'grounded-fallback',invalid_json:'grounded-fallback',regression:'grounded-fallback',guardrail:'grounded-fallback',
    incomplete:'grounded-fallback',error:'grounded-fallback',stream_error:'grounded-fallback',no_usage:'grounded-ai'};
  for(const [kind,expected] of Object.entries(cases)){
    const p=createHybridPlanner({...mockConfig,invokeStream:mockedStream(kind)});
    const r=await p(example);
    assert.equal(r.trust.mode,expected,kind);
    assert.ok(validPlan(r.plan));assert.ok(validateGroundedPlan(r.plan,example).ok);
    assert.ok(r.metrics.quality.quality>=r.metrics.baseline_quality-1e-9);
    if(kind==='regression')assert.equal(r.metrics.reason,'quality_regression');
    if(kind==='error'||kind==='stream_error'||kind==='no_usage')assert.equal(r.metrics.inference_cost_usd,null);
    else assert.equal(r.metrics.total_tokens,1266);
    if(kind==='guardrail')assert.equal(r.metrics.guardrail_intervened,true);
    if(kind==='hallucination')assert.equal(r.metrics.candidate_valid,false);
    tests[kind]={status:'pass',outcome:r.trust.mode,reason:r.metrics.reason};
  }
  assert.ok(Math.abs(estimateCost(stubUsage,fixturePricing)-0.00459)<1e-12);
  assert.equal(estimateCost(null,fixturePricing),null);
  assert.equal(estimateCost(stubUsage,{...fixturePricing,accounting:'unknown'}),null);
  assert.ok(Math.abs(estimateCost({inputTokens:1200,outputTokens:66,cacheReadInputTokens:100,cacheWriteInputTokens:200},{
    accounting:'inclusive',rates:{uncachedInput:3,output:15,cacheRead:.3,cacheWrite:3.75}
  })-(900*3+66*15+100*.3+200*3.75)/1e6)<1e-12);
  tests.cost_buckets={status:'pass',fixture_only:true};
}

// Explicit live run: bounded to 1–12 paid model attempts, no auto retries.
// Never infer price or silently switch models. SDK uses role/SSO/profile credentials.
let plannerConfig,limit;
if(live){
  const required=['AWS_REGION','BEDROCK_MODEL_ID','BEDROCK_GUARDRAIL_ID','BEDROCK_GUARDRAIL_VERSION'];
  const absent=required.filter(k=>!process.env[k]?.trim());
  if(process.env.RUN_LIVE_BEDROCK!=='1'||absent.length){
    console.error(JSON.stringify({status:'blocked',reason:'live configuration/opt-in required',missing:absent,live_model_calls:0}));
    process.exit(2);
  }
  limit=Number(process.env.BENCHMARK_COLD_REQUESTS||6);
  if(!Number.isInteger(limit)||limit<1||limit>12)throw Error('BENCHMARK_COLD_REQUESTS must be 1–12');
  const {createBedrockTransport}=await import('../production/bedrock/src/bedrock-transport.mjs');
  plannerConfig={modelId:process.env.BEDROCK_MODEL_ID,guardrailIdentifier:process.env.BEDROCK_GUARDRAIL_ID,
    guardrailVersion:process.env.BEDROCK_GUARDRAIL_VERSION,pricing:pricingConfig(),
    invokeStream:createBedrockTransport({region:process.env.AWS_REGION})};
}else{
  limit=40;
  plannerConfig={...mockConfig,invokeStream:mockedStream('valid',5)};
}
const plan=createHybridPlanner(plannerConfig);
const subsets=Array.from({length:16},(_,i)=>['culture','food','outdoors','shopping'].filter((_,j)=>i&(1<<j)));
const cases=[];
for(const group of ['family','couple','solo','friends'])for(const interests of subsets)
  cases.push({...example,group,interests});
const workload=live?[example,...cases.filter(x=>!(x.group===example.group&&x.interests.join('|')===example.interests.join('|')))].slice(0,limit):cases.slice(0,limit);
const backend=[];
const localEvents=[];
const backendEndpoint=live?'https://local-adapter.invalid/live':'https://local-adapter.invalid/mock';
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
  assert.equal(url,backendEndpoint);
  const {preferences}=JSON.parse(options.body);
  const result=await plan(preferences);
  backend.push(result.metrics);
  return {ok:true,json:async()=>result};
};
let exampleDays=null;
async function clientCall(p){
  let observation;
  const t=performance.now();
  const r=await requestSafePlan({endpoint:backendEndpoint,preferences:p,onMetric:m=>observation=m});
  assert.ok(observation);
  assert.ok(validateGroundedPlan(r.plan,p).ok);
  const row={...observation,latency_ms:performance.now()-t};
  localEvents.push(row);
  if(!exampleDays)exampleDays=r.plan.days;
  return r;
}
let liveBlocked=null;
try{
  // Stop after first rejected/unknown-token live inference to avoid repeated charges.
  for(const p of workload){
    const r=await clientCall(p);
    if(live&&(backend.at(-1)?.total_tokens===null||r.trust.reason==='provider_timeout')){
      liveBlocked='first live attempt returned no confirmed usage; stopped to avoid repeated charges';
      break;
    }
    if(live&&r.trust.mode!=='grounded-ai'){
      liveBlocked='live model output did not pass hybrid validation; stopped before repeated calls';
      break;
    }
  }
  if(!liveBlocked){
    const repeats=live?limit:60;
    for(let i=0;i<repeats;i++){
      const p=workload[i%workload.length];
      await clientCall({...p,interests:[...p.interests].reverse()});
    }
  }
  if(!live){
    assert.equal(backend.length,40);
    assert.equal(localEvents.filter(x=>x.cache_status==='hit').length,60);
    assert.ok(localEvents.every(x=>x.outcome==='grounded-ai'));
    // Verify client does not cache server fallbacks or falsely label them as AI.
    const bad=createHybridPlanner({...mockConfig,invokeStream:mockedStream('hallucination')});
    const badEndpoint='https://local-adapter.invalid/bad';
    let calls=0;
    globalThis.fetch=async()=>{calls++;const r=await bad(example);return {ok:true,json:async()=>r};};
    for(let i=0;i<2;i++){
      let e;
      const r=await requestSafePlan({endpoint:badEndpoint,preferences:example,onMetric:x=>e=x});
      assert.equal(r.trust.mode,'grounded-fallback');assert.equal(e.cache_status,'miss');
      assert.equal(e.total_tokens,1266);
    }
    assert.equal(calls,2);
    tests.fallback_not_cached_or_relabelled={status:'pass'};
  }
}finally{globalThis.fetch=originalFetch;}
const summary=summarizePlannerMetrics(localEvents);
const ttfc=backend.map(x=>x.first_text_chunk_ms).filter(Number.isFinite);
const cacheSummary=summary.cache;
const cost=summary.known_inference_cost_usd;
const result={
  scope:live?'REAL Bedrock streaming calls through hybrid core; local client adapter (not deployed HTTP API).':'SIMULATED model transport only; timings measure local application path with 5ms artificial delay. Token usage and prices are artificial test fixtures.',
  status:liveBlocked?'partial':'completed',blocker:liveBlocked,
  route:'Delhi to Udaipur; 7 full sightseeing days',runtime:process.version,model_id:plannerConfig.modelId,
  benchmark:summary,
  cold_provider_attempts:backend.length,real_bedrock_calls_attempted:live?backend.length:0,
  real_bedrock_responses_with_usage:live?backend.filter(x=>x.total_tokens!==null).length:0,
  first_text_chunk_p95_ms:percentile(ttfc,95),
  p95_cache_hit_ms:percentile(localEvents.filter(x=>x.cache_status==='hit').map(x=>x.latency_ms),95),
  p95_cache_miss_ms:percentile(localEvents.filter(x=>x.cache_status==='miss').map(x=>x.latency_ms),95),
  model_candidates_accepted:backend.filter(x=>x.outcome==='grounded-ai').length,
  model_candidates_rejected:backend.filter(x=>x.candidate_valid===false).length,
  fallbacks:backend.filter(x=>x.outcome==='grounded-fallback').length,
  actual_inference_cost_usd:live?cost:null,
  actual_cost_per_itinerary_usd:live&&cost!==null?cost/localEvents.length:null,
  actual_cold_cost_per_itinerary_usd:live&&cost!==null&&backend.length?cost/backend.length:null,
  full_aws_bill_usd:null,
  tests,model_observations:backend,client_observations:localEvents,example_days:exampleDays
};
console.log(JSON.stringify(result,null,2));
if(liveBlocked)process.exitCode=2;
