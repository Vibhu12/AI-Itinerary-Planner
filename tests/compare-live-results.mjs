import {readFileSync} from 'node:fs';
const [beforePath,afterPath]=process.argv.slice(2);
if(!beforePath||!afterPath)throw Error('Pass baseline and optimized live benchmark JSON files.');
const [before,after]=[beforePath,afterPath].map(f=>JSON.parse(readFileSync(f,'utf8')));
if([before,after].some(x=>x.status!=='complete'||x.mode!=='live local Ollama')||
  before.optimization_mode!=='baseline'||after.optimization_mode!=='optimized'||before.model!==after.model||
  JSON.stringify(before.workload)!==JSON.stringify(after.workload)||before.route!==after.route||
  before.requested!==after.requested)throw Error('Comparable complete live results required (same model and workload; baseline then optimized).');
const b=before.benchmark,a=after.benchmark;
const vals=(x)=>({p95_api_ms:x.p95_ms,p95_client_ms:x.client_p95_ms,mean_api_ms:x.mean_ms,first_model_text_p95_ms:x.p95_first_text_chunk_ms,
  model_calls:x.provider_calls,total_tokens:x.total_tokens,cache_hit_rate_pct:x.cache.hit_rate_pct,quality_score:x.quality.score,
  hard_pass:x.quality.hard_pass,fallbacks:x.fallbacks,prompt_bytes:x.prompt_bytes,compute_cost_estimate_usd:x.compute_cost_estimate_usd});
const left=vals(b),right=vals(a);
console.log(JSON.stringify({model:before.model,workload:before.workload,baseline_warmup:before.warmup,optimized_warmup:after.warmup,
  baseline:left,optimized:right,absolute_change:Object.fromEntries(Object.keys(left).map(k=>[k,Number.isFinite(left[k])&&Number.isFinite(right[k])?right[k]-left[k]:null])),
  quality_proxy_non_regressive:a.quality.score>=b.quality.score-1e-9&&a.quality.hard_pass>=b.quality.hard_pass,
  note:'Actual all-in cost depends on the host. Quality proxy does not verify live availability or user satisfaction; repeat on identical host/load before release.'},null,2));
