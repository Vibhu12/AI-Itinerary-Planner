import {mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {dirname} from 'node:path';
import {summarizePlannerMetrics,percentile} from '../../dist/ai/planner-metrics.mjs';
const known=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const sum=xs=>xs.every(v=>known(v)!==null)?xs.reduce((a,b)=>a+b,0):null;
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const p95=xs=>percentile(xs.filter(Number.isFinite),95);
const MAX=1000;
export function computeRate(env=process.env){
  if(!env.LOCAL_COMPUTE_USD_PER_HOUR?.trim())return null;
  const n=Number(env.LOCAL_COMPUTE_USD_PER_HOUR);
  if(known(n)===null)throw Error('Invalid LOCAL_COMPUTE_USD_PER_HOUR');
  return n;
}
export function metricFor(result,status,elapsed,rate=null,modelId=result.metrics.model_id){
  const m=result.metrics,charged=status==='miss',attempt=charged&&m.provider_attempted;
  const usage=k=>attempt?(known(m[k])):0;
  const compute=attempt?(rate===null||known(m.latency_ms)===null?null:m.latency_ms*rate/3600000):0;
  return {event:'local_itinerary',model_id:modelId,provider:'ollama',
    cache_status:status,provider_attempted:attempt,prompt_bytes:attempt?known(m.prompt_bytes):0,outcome:result.trust.mode,reason:m.reason,
    quality:m.quality,baseline_quality:m.baseline_quality,candidate_quality:charged?m.candidate_quality:null,
    latency_ms:elapsed,model_latency_ms:attempt?known(m.model_latency_ms):null,
    first_text_chunk_ms:attempt?known(m.first_text_chunk_ms):null,
    input_tokens:usage('input_tokens'),output_tokens:usage('output_tokens'),total_tokens:usage('total_tokens'),
    cache_read_input_tokens:attempt?known(m.cache_read_input_tokens):0,
    inference_cost_usd:0,compute_cost_estimate_usd:compute,compute_rate_usd_per_hour:rate,
    local_telemetry:attempt?m.local_telemetry:null};
}
export function summarizeLocal(records){
  const base=summarizePlannerMetrics(records),misses=records.filter(r=>r.cache_status==='miss'),attempts=records.filter(r=>r.provider_attempted);
  const cost=sum(records.map(r=>r.compute_cost_estimate_usd));
  return {...base,provider_calls:attempts.length,accepted_model:attempts.filter(r=>r.outcome==='grounded-ai').length,
    fallbacks:records.filter(r=>r.outcome==='grounded-fallback'&&r.reason!=='rule_quality_ceiling').length,
    rule_routed_requests:records.filter(r=>r.reason==='rule_quality_ceiling').length,rule_routed_misses:misses.filter(r=>r.reason==='rule_quality_ceiling').length,
    date_reuse_requests:records.filter(r=>r.date_reuse).length,prompt_bytes:sum(records.map(r=>r.prompt_bytes)),
    p95_first_progress_emitted_ms:p95(records.map(r=>r.first_progress_emitted_ms)),
    p95_miss_ms:p95(misses.map(r=>r.latency_ms)),p95_hit_ms:p95(records.filter(r=>r.cache_status==='hit').map(r=>r.latency_ms)),
    p95_first_text_chunk_ms:p95(attempts.map(r=>r.first_text_chunk_ms)),
    token_usage_complete_calls:attempts.filter(r=>known(r.total_tokens)!==null).length,
    prompt_cache_read_tokens:sum(attempts.map(r=>r.cache_read_input_tokens)),
    baseline_quality:mean(records.map(r=>r.baseline_quality).filter(Number.isFinite)),
    mean_quality_delta:mean(records.map(r=>r.quality.quality-r.baseline_quality)),
    mean_decode_tokens_per_second:mean(attempts.map(r=>r.local_telemetry?.output_tokens_per_second).filter(Number.isFinite)),
    external_inference_fee_usd:0,compute_cost_estimate_usd:cost,
    mean_compute_cost_per_request_usd:cost!==null&&records.length?cost/records.length:null,
    actual_total_cost_usd:null};
}
// Rolling metrics contain no preferences, plans, prompts, user IDs, or request keys.
// Atomic replacement; report persistence failures rather than pretending data was saved.
export class LocalMetrics{
  constructor(path=null){
    this.path=path;this.records=[];this.persistence_ok=path?true:null;
    if(path){try{mkdirSync(dirname(path),{recursive:true});const previous=JSON.parse(readFileSync(path,'utf8'));if(!Array.isArray(previous))throw Error('invalid log');this.records=previous.slice(-MAX);}catch(e){if(e.code!=='ENOENT')this.persistence_ok=false;}}
  }
  add(record){
    this.records.push(record);if(this.records.length>MAX)this.records.shift();
    if(this.path){try{writeFileSync(this.path+'.tmp',JSON.stringify(this.records),{mode:0o600});renameSync(this.path+'.tmp',this.path);this.persistence_ok=true;}
      catch{this.persistence_ok=false;try{rmSync(this.path+'.tmp',{force:true});}catch{}}}
  }
  snapshot(){return {window:'last_1000_requests',persistence_ok:this.persistence_ok,...summarizeLocal(this.records)};}
}
