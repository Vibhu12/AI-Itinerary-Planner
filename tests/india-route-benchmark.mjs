import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {cities,groups,paces,interests} from '../dist/catalog.mjs';
import {airports,findOffers,makeTrip,getOffer,validTrip,tripMatchesPlan,plusDays} from '../dist/packages.mjs';
import {generate,validPlan,validPrefs,getPlace} from '../dist/engine.mjs';
import {validateGroundedPlan} from '../dist/ai/grounding.mjs';
import {requestSafePlan} from '../dist/ai/planner-client.mjs';
import {scorePlan,summarizePlannerMetrics} from '../dist/ai/planner-metrics.mjs';
import {installIndiaRouteFixture} from './india-route-fixture.mjs';

const example = {city:'udaipur',days:7,group:'family',pace:'balanced',interests:['culture','food','outdoors'],date:'2027-02-09'};
assert.equal(findOffers({airport:'DEL',city:'udaipur',nights:8}).length,0);
assert.equal(validPrefs(example),true);
assert.equal(validPrefs({...example,city:'mallorca'}),false);
// Seven-day Udaipur now works in the shared engine; offer remains a test fixture.
installIndiaRouteFixture();
const offer=findOffers({airport:'DEL',city:'udaipur',nights:8})[0];
assert.ok(offer);
assert.equal(airports[offer.airport],'Delhi');
assert.equal(cities[offer.city].country,'India');
assert.equal(findOffers({airport:'MAN',city:'udaipur',nights:8}).length,0);
assert.equal(findOffers({airport:'DEL',city:'mallorca',nights:8}).length,0);
const trip=makeTrip(offer,'2027-02','family');
assert.ok(validTrip(trip));
assert.equal(getOffer(trip).airport,'DEL');
assert.equal(plusDays(trip.arrival,1),example.date);
assert.equal(tripMatchesPlan(trip,{prefs:example}),true);
const shorter=makeTrip(findOffers({airport:'DEL',city:'udaipur',nights:6})[0],'2027-02','family');
assert.equal(tripMatchesPlan(shorter,{prefs:{...example,days:5}}),true);
assert.equal(tripMatchesPlan(shorter,{prefs:example}),false);
assert.equal(validPrefs({...example,days:8}),false);
assert.equal(validPrefs({...example,city:'unknown'}),false);
assert.equal(validPrefs({...example,date:'2027-02-30'}),false);
const sample=await requestSafePlan({endpoint:'',preferences:example});
assert.ok(tripMatchesPlan(trip,sample.plan));
assert.equal(sample.plan.days.flat().length,21);
assert.equal(new Set(sample.plan.days.flat()).size,21);
const fabricated=structuredClone(sample.plan);
fabricated.days[0][0]=99999;
assert.equal(validateGroundedPlan(fabricated,example).ok,false);
const changed=structuredClone(sample.plan); changed.prefs.group='solo';
assert.equal(validateGroundedPlan(changed,example).ok,false);
const duplicated=structuredClone(sample.plan);duplicated.days[0][1]=duplicated.days[0][0];
assert.equal(validateGroundedPlan(duplicated,example).ok,false);

const names=Object.keys(interests);
const subsets=Array.from({length:2**names.length},(_,mask)=>names.filter((_,i)=>mask&(1<<i)));
const workload=[];
for(const group of Object.keys(groups)) for(const pace of Object.keys(paces)) for(const interests of subsets)
 for(const month of ['2027-02','2027-03']){
   const t=makeTrip(offer,month,group);
   const p={city:'udaipur',days:7,group,pace,interests,date:plusDays(t.arrival,1)};
   assert.ok(tripMatchesPlan(t,{prefs:p}));
   workload.push({p,t});
 }
assert.equal(workload.length,256);
for(let i=0;i<200;i++) await requestSafePlan({endpoint:'',preferences:workload[i].p});
const records=[];
const start=performance.now();
for(let repeat=0;repeat<20;repeat++) for(const {p,t} of workload){
  let actual;
  const t0=performance.now();
  const result=await requestSafePlan({endpoint:'',preferences:p,onMetric:e=>actual=e});
  const elapsed=performance.now()-t0;
  assert.ok(actual);
  assert.equal(actual.cache_status,'not_applicable');
  assert.equal(actual.total_tokens,0);assert.equal(actual.inference_cost_usd,0);
  assert.equal(result.trust.mode,'grounded-fallback');
  assert.ok(validPlan(result.plan));assert.ok(tripMatchesPlan(t,result.plan));assert.ok(validateGroundedPlan(result.plan,p).ok);
  assert.equal(result.plan.days.length,7);
  assert.equal(result.plan.days.flat().length,p.pace==='balanced'?21:14);
  assert.deepEqual(actual.quality,scorePlan(result.plan,p));
  records.push({...actual,latency_ms:elapsed});
}
const wall=performance.now()-start;
const publicPath=summarizePlannerMetrics(records);
// Seven calendar days = six nights, so only five full sightseeing days.
// Execute the actual planner as well as the package-duration check.
const shortRecords=[];
const shortOffer=findOffers({airport:'DEL',city:'udaipur',nights:6})[0];
for(const {p} of workload){
  const t=makeTrip(shortOffer,p.date.slice(0,7),p.group);
  const prefs={...p,days:5,date:plusDays(t.arrival,1)};
  assert.ok(tripMatchesPlan(t,{prefs}));
  let metric;
  const started=performance.now();
  const result=await requestSafePlan({endpoint:'',preferences:prefs,onMetric:e=>metric=e});
  const elapsed=performance.now()-started;
  assert.ok(tripMatchesPlan(t,result.plan));
  assert.ok(validateGroundedPlan(result.plan,prefs).ok);
  assert.equal(result.plan.days.length,5);
  shortRecords.push({...metric,latency_ms:elapsed});
}
const endpoint='https://benchmark.invalid/india';
const savedFetch=globalThis.fetch;
let calls=0;
globalThis.fetch=async (url,options)=>{
  assert.equal(url,endpoint); calls++;
  const {preferences}=JSON.parse(options.body);
  await new Promise(r=>setTimeout(r,5));
  return {ok:true,json:async()=>({plan:generate(preferences),trust:{mode:'grounded-ai'}})};
};
const mockRecords=[];
const distinct=workload.slice(0,40).map(x=>x.p);
async function mock(p,expected){
  let actual;
  const start=performance.now();
  const r=await requestSafePlan({endpoint,preferences:p,onMetric:e=>actual=e});
  const elapsed=performance.now()-start;
  assert.equal(actual.cache_status,expected);
  assert.equal(r.trust.mode,'grounded-ai');
  assert.ok(validateGroundedPlan(r.plan,p).ok);
  mockRecords.push({...actual,latency_ms:elapsed});
}
let concurrent;
try{
  for(const p of distinct) await mock(p,'miss');
  for(let i=0;i<60;i++){
    const p=distinct[i%40];
    await mock({...p,interests:[...p.interests].reverse()},'hit');
  }
  assert.equal(calls,40);
  const events=[];const extra={...distinct[0],date:'2027-04-09'};
  await Promise.all([
    requestSafePlan({endpoint,preferences:extra,onMetric:e=>events.push(e)}),
    requestSafePlan({endpoint,preferences:extra,onMetric:e=>events.push(e)})
  ]);
  concurrent={events:events.map(e=>e.cache_status).sort(),backend_calls:calls-40};
  assert.deepEqual(concurrent.events,['coalesced','miss']);
  assert.equal(concurrent.backend_calls,1);
}finally{globalThis.fetch=savedFetch;}
const report={
  runtime:process.version,
  scope:'Local engine and package selection with an isolated India test fixture; no published UI, no real LLM, no actual airfare/booking/maps queries.',
  before:{india_offer_matches:0,seven_day_request_accepted:true,scope:'shared catalogue enabled; offer fixture not yet installed'},
  after:{origin:airports[offer.airport],destination:cities[offer.city].name,nights:offer.nights,arrival:trip.arrival,first_planned_day:example.date,return:plusDays(trip.arrival,offer.nights),full_planned_days:7,catalogue_stops:cities.udaipur.places.length,catalogue_areas:cities.udaipur.areas.length,seven_calendar_day_package_full_days:5},
  distinct_cases:workload.length,repetitions:20,warmup_requests:200,
  seven_calendar_days:{nights:6,full_sightseeing_days:5,arrival_and_departure_days:2,...summarizePlannerMetrics(shortRecords)},
  local_path:{...publicPath,wall_ms:wall,real_llm_calls:0,all_in_cost_usd:null},
  mock_endpoint:{...summarizePlannerMetrics(mockRecords),stub_calls:40,simulated_latency_ms:5,real_llm_calls:0,hit_p95_ms:summarizePlannerMetrics(mockRecords.filter(x=>x.cache_status==='hit')).p95_ms,miss_p95_ms:summarizePlannerMetrics(mockRecords.filter(x=>x.cache_status==='miss')).p95_ms,concurrent},
  sample:{preferences:example,quality:scorePlan(sample.plan,example),days:sample.plan.days.map((ids,i)=>({day:i+1,date:plusDays(example.date,i),stops:ids.map(id=>{const p=getPlace(sample.plan,id);return {name:p.name,area:p.area,type:p.type};})}))},
  guardrail_checks:{invalid_city:'pass',eight_days:'pass',invalid_date:'pass',bad_airport_filter:'pass',package_duration:'pass',invented_venue:'pass',changed_traveller_group:'pass',duplicate_stop:'pass'}
};
console.log(JSON.stringify(report,null,2));
