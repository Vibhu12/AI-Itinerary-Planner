// Real model only. Same reproducible workload for each mode. Restart planner
// between runs (empty itinerary cache) and record model warm/cold state.
import {summarizeLocal} from '../production/local/metrics.mjs';
import {validPlan} from '../dist/engine.mjs';
import {percentile} from '../dist/ai/planner-metrics.mjs';
import {workload} from './optimization-workload.mjs';
import os from 'node:os';
const base='http://127.0.0.1:8080';
const limit=Number(process.env.BENCHMARK_COLD_REQUESTS||6);
if(!Number.isInteger(limit)||limit<2||limit>40)throw Error('BENCHMARK_COLD_REQUESTS must be 2–40');
let health;
try{
 const response=await fetch(base+'/health',{signal:AbortSignal.timeout(4000)});health=await response.json();
 if(!response.ok||health.mode!=='ollama'||health.status!=='ready')throw Error('model_not_ready');
}catch(e){console.log(JSON.stringify({status:'blocked',reason:'No ready real local Ollama server; start Docker, pull Qwen and wait for /health. No actual inference was run.',live_model_calls:0,metrics:null},null,2));process.exit(2);}
const items=workload(limit),records=[],wall=[];
let failure=null;
for(const prefs of items){
  try{
    const start=performance.now();
    const response=await fetch(base+'/api/itinerary',{method:'POST',headers:{'content-type':'application/json',accept:'application/x-ndjson'},body:JSON.stringify({preferences:prefs}),signal:AbortSignal.timeout(250000)});
    let data;if(response.headers.get('content-type')?.includes('ndjson')){
      const lines=(await response.text()).trim().split('\n').map(JSON.parse);if(lines.at(-1)?.type!=='result')throw Error('missing validated response');
      data=lines.at(-1).payload;
    }else data=await response.json();
    if(!response.ok||!validPlan(data.plan)||!data.metrics||data.plan.prefs.date!==prefs.date)throw Error('invalid API response');
    wall.push(performance.now()-start);records.push(data.metrics);
  }catch(e){failure=e.message;break;}
}
const summary=summarizeLocal(records);
const complete=records.length===items.length&&summary.provider_calls>0&&summary.token_usage_complete_calls===summary.provider_calls;
console.log(JSON.stringify({status:failure?'partial':complete?'complete':'incomplete',mode:'live local Ollama',
  model:health.model,optimization_mode:health.optimization_mode,warmup:health.warmup,
  caller_hardware:{platform:os.platform(),arch:os.arch(),logical_cpus:os.cpus().length,ram_gb:os.totalmem()/1024**3},
  route:'Delhi → Udaipur (destination planning only, no live transport)',days:7,
  workload:{distinct:limit,exact_repeats:limit,date_only_changes:Math.ceil(limit/2)},
  requested:items.length,error:failure,benchmark:{...summary,client_p95_ms:percentile(wall,95)},requests:records},null,2));
if(!complete||failure)process.exitCode=1;
