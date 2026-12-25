import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {cities,groups,paces,interests} from '../dist/catalog.mjs';
import {generate,validPlan} from '../dist/engine.mjs';
import {validateGroundedPlan} from '../dist/ai/grounding.mjs';
import {requestSafePlan} from '../dist/ai/planner-client.mjs';
import {scorePlan,summarizePlannerMetrics,inferenceCostUSD} from '../dist/ai/planner-metrics.mjs';

const mode=process.argv[2]??'baseline';
const interestNames=Object.keys(interests);
const subsets=Array.from({length:2**interestNames.length},(_,mask)=>interestNames.filter((_,i)=>mask&(1<<i)));
const workload=[];
for(const city of Object.keys(cities).filter(city=>city!=='udaipur')) for(const days of [1,2,3,4,5,6]) for(const group of Object.keys(groups))
  for(const pace of Object.keys(paces)) for(const chosen of subsets) for(const date of ['', '2027-02-09'])
    workload.push({city,days,group,pace,interests:chosen,date});

// All timing samples measure only requestSafePlan (same code as the website), not browser rendering.
// No real API calls; mock fetch is installed only for the separate cache scenario.
for(const p of workload.slice(0,200)) await requestSafePlan({endpoint:'',preferences:p});
const records=[];
const t0=performance.now();
for(const p of workload){
  let event;
  const start=performance.now();
  const result=await requestSafePlan({endpoint:'',preferences:p,onMetric:x=>event=x});
  const elapsed=performance.now()-start;
  const quality=scorePlan(result.plan,p);
  if(mode==='instrumented'){
    assert.ok(event,'a real runtime observation is required');
    assert.equal(event.cache_status,'not_applicable');
    assert.ok(Number.isFinite(event.latency_ms));
    assert.equal(event.input_tokens,0);
    assert.equal(event.output_tokens,0);
    assert.equal(event.total_tokens,0);
    assert.equal(event.inference_cost_usd,0);
    assert.deepEqual(event.quality,quality);
  }
  assert.equal(validPlan(result.plan),true);
  assert.equal(validateGroundedPlan(result.plan,p).ok,true);
  assert.equal(result.trust.mode,'grounded-fallback');
  records.push({...event,latency_ms:elapsed,cache_status:'not_applicable',input_tokens:0,output_tokens:0,total_tokens:0,inference_cost_usd:0,quality});
}
const publicPathWall=performance.now()-t0;
let providerCalls=0;
const originalFetch=globalThis.fetch;
const endpoint='https://benchmark.invalid/planner';
globalThis.fetch=async (url,options)=>{
  assert.equal(url,endpoint);
  providerCalls++;
  const {preferences}=JSON.parse(options.body);
  // A minimal local fake transport is not a real AI model or production network.
  await new Promise(r=>setTimeout(r,5));
  return {ok:true,json:async()=>({plan:generate(preferences),trust:{mode:'grounded-ai'}})};
};
const fixture=Array.from({length:40},(_,i)=>({...workload[i*7],date:'2027-02-09'}));
// Explicitly deduplicate selected preferences and ensure distinct fixture keys.
const unique=[...new Map(fixture.map(p=>[JSON.stringify(p),p])).values()];
assert.equal(unique.length,40);
const mockRecords=[];
async function mocked(p,expectedCacheStatus){
  let actual;
  const before=providerCalls,start=performance.now();
  const result=await requestSafePlan({endpoint,preferences:p,onMetric:x=>actual=x});
  const elapsed=performance.now()-start;
  const inferred=providerCalls>before?'miss':'hit';
  assert.equal(inferred,expectedCacheStatus);
  if(mode==='instrumented'){assert.ok(actual);assert.equal(actual.cache_status,expectedCacheStatus);assert.equal(actual.total_tokens,expectedCacheStatus==='hit'?0:null);}
  assert.equal(result.trust.mode,'grounded-ai');
  assert.equal(validateGroundedPlan(result.plan,p).ok,true);
  mockRecords.push({...actual,latency_ms:elapsed,cache_status:inferred,input_tokens:null,output_tokens:null,total_tokens:null,inference_cost_usd:null,quality:scorePlan(result.plan,p)});
}
try{
  for(const p of unique) await mocked(p,'miss');
  for(let i=0;i<60;i++){
    const p=unique[i%unique.length];
    await mocked({...p,interests:[...p.interests].reverse()},'hit');
  }
}finally{globalThis.fetch=originalFetch;}
assert.equal(providerCalls,40);
// Independent coalescing scenario: two simultaneous identical requests.
if(mode==='instrumented'){
  const p={...unique[0],date:'2027-03-01'}, events=[];
  globalThis.fetch=async (url,options)=>{
    await new Promise(r=>setTimeout(r,10));
    return {ok:true,json:async()=>({plan:generate(JSON.parse(options.body).preferences),trust:{mode:'grounded-ai'}})};
  };
  try{
    await Promise.all([
      requestSafePlan({endpoint,preferences:p,onMetric:e=>events.push(e)}),
      requestSafePlan({endpoint,preferences:p,onMetric:e=>events.push(e)})
    ]);
    assert.deepEqual(events.map(x=>x.cache_status).sort(),['coalesced','miss']);
  }finally{globalThis.fetch=originalFetch;}
}
const costFixture=inferenceCostUSD({uncachedInput:1000,output:200,cacheRead:500,cacheWrite:100},{uncachedInput:3,output:15,cacheRead:.3,cacheWrite:3.75});
assert.ok(Math.abs(costFixture-.006525)<1e-12);
assert.equal(inferenceCostUSD(null,null),null);
console.log(JSON.stringify({
  runtime:process.version,mode,
  public_path:{...summarizePlannerMetrics(records),wall_ms:publicPathWall,external_model_calls:0,external_llm_spend_usd:0,all_in_hosting_cost_usd:null},
  mock_endpoint:{...summarizePlannerMetrics(mockRecords),provider_stub_calls:providerCalls,real_llm_calls:0,miss_p95_ms:summarizePlannerMetrics(mockRecords.filter(x=>x.cache_status==='miss')).p95_ms,hit_p95_ms:summarizePlannerMetrics(mockRecords.filter(x=>x.cache_status==='hit')).p95_ms},
  cost_calculator_unit_test:{status:'pass',illustrative_cost_usd:costFixture,not_real_price:true}
},null,2));
