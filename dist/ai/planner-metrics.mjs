// Anonymous, local planning metrics. Never record preferences, URLs or plans.
// For a deployed API, ship aggregate events to an authorized telemetry sink.
import {cities, interests} from '../catalog.mjs';
import {slotNames} from '../engine.mjs';

export function percentile(values, q) {
  if (!values.length) return null;
  if (!Number.isFinite(q) || q < 0 || q > 100 || values.some(x => !Number.isFinite(x))) throw new RangeError('invalid percentile inputs');
  const data = [...values].sort((a,b)=>a-b);
  const i = (data.length-1)*q/100, lo=Math.floor(i), hi=Math.ceil(i);
  return data[lo]+(data[hi]-data[lo])*(i-lo);
}

// This is an offline catalogue suitability proxy, not an LLM judge or travel guarantee.
export function scorePlan(plan, expected) {
  const catalogue = cities[expected.city]?.places ?? [];
  const byId = new Map(catalogue.map(p=>[p.id,p]));
  const slots = slotNames[expected.pace]?.length ?? 0;
  const days = Array.isArray(plan?.days) ? plan.days : [];
  const ids = days.flat();
  const schema = Number(days.length===expected.days && days.every(d=>Array.isArray(d)&&d.length===slots) && ids.every(Number.isInteger) && new Set(ids).size===ids.length);
  const grounding = Number(ids.length>0 && ids.every(id=>byId.has(id)));
  const p = plan?.prefs;
  const sameInterests = Array.isArray(p?.interests)&&[...new Set(p.interests)].sort().join('|')===[...new Set(expected.interests)].sort().join('|');
  const constraints = Number(Boolean(p)&&['city','days','group','pace','date'].every(k=>p[k]===expected[k])&&sameInterests);
  const wanted = new Set(expected.interests.filter(t=>Object.hasOwn(interests,t)));
  const feasible = Math.min(expected.days*slots,catalogue.filter(x=>wanted.has(x.type)).length);
  const matched = new Set(ids.filter(id=>wanted.has(byId.get(id)?.type))).size;
  const interestFit = wanted.size && feasible ? Math.min(1,matched/feasible) : null;
  let transitions=0, sameArea=0;
  for(const day of days) if(Array.isArray(day)) for(let i=1;i<day.length;i++){
    transitions++;
    const a=byId.get(day[i-1]), b=byId.get(day[i]);
    if(a&&b&&a.area===b.area) sameArea++;
  }
  const cohesion=transitions ? sameArea/transitions : 0;
  const weighted = [[schema,25],[grounding,25],[constraints,25],[interestFit,15],[cohesion,10]].filter(([v])=>v!==null);
  const quality = weighted.reduce((sum,[v,w])=>sum+v*w,0)/weighted.reduce((sum,[,w])=>sum+w,0)*100;
  return {schema,grounding,constraints,interestFit,cohesion,quality,hardPass:Boolean(schema&&grounding&&constraints)};
}

// Rates are USD per million explicitly classified billable tokens.
// Do NOT infer billable buckets from provider-specific counters without verifying the model/API.
export function inferenceCostUSD(billable, rates) {
  const keys=['uncachedInput','output','cacheRead','cacheWrite'];
  if(!billable||!rates||keys.some(k=>!Number.isFinite(billable[k])||billable[k]<0||!Number.isFinite(rates[k])||rates[k]<0)) return null;
  return keys.reduce((sum,k)=>sum+billable[k]*rates[k]/1_000_000,0);
}

const average = values => values.length ? values.reduce((s,v)=>s+v,0)/values.length : null;
const sumKnown = values => values.every(Number.isFinite) ? values.reduce((s,v)=>s+v,0) : null;

export function summarizePlannerMetrics(records) {
  const times=records.map(r=>r.latency_ms).filter(Number.isFinite);
  const cache=records.filter(r=>['hit','miss','coalesced'].includes(r.cache_status));
  const hits=cache.filter(r=>r.cache_status==='hit').length;
  const misses=cache.filter(r=>r.cache_status==='miss').length;
  const coalesced=cache.filter(r=>r.cache_status==='coalesced').length;
  const scores=records.map(x=>x.quality).filter(Boolean);
  const mean = k => average(scores.map(x=>x[k]).filter(Number.isFinite));
  return {
    requests:records.length, timed_requests:times.length,
    p50_ms:percentile(times,50),p95_ms:percentile(times,95),p99_ms:percentile(times,99),mean_ms:average(times),
    cache:{eligible_requests:cache.length,hits,misses,coalesced,hit_rate_pct:cache.length?100*hits/cache.length:null,avoid_backend_pct:cache.length?100*(hits+coalesced)/cache.length:null},
    input_tokens:sumKnown(records.map(r=>r.input_tokens)),
    output_tokens:sumKnown(records.map(r=>r.output_tokens)),
    total_tokens:sumKnown(records.map(r=>r.total_tokens)),
    known_inference_cost_usd:sumKnown(records.map(r=>r.inference_cost_usd)),
    quality:{evaluated:scores.length,hard_pass:scores.filter(s=>s.hardPass).length,score:mean('quality'),schema:mean('schema'),grounding:mean('grounding'),constraints:mean('constraints'),interest_fit:mean('interestFit'),area_cohesion:mean('cohesion')}
  };
}

// A bounded in-memory buffer; disabled from persistent sharing by design.
const localRecords = [];
const MAX_LOCAL_RECORDS = 1000;
export function recordPlannerMetric(event) {
  localRecords.push(structuredClone(event));
  if(localRecords.length>MAX_LOCAL_RECORDS) localRecords.shift();
}
export function getPlannerMetrics(){return summarizePlannerMetrics(localRecords);}
export function clearPlannerMetrics(){localRecords.length=0;}
