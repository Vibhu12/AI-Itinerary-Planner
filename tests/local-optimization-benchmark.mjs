// Real HTTP and controlled simulated model workload. No live model or paid inference.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createLocalServer} from '../production/local/server.mjs';
import {DEFAULT_MODEL} from '../production/local/ollama-transport.mjs';
import {summarizeLocal} from '../production/local/metrics.mjs';
import {percentile,scorePlan} from '../dist/ai/planner-metrics.mjs';
import {generate,validPlan,alternatives,replacePlanStop} from '../dist/engine.mjs';
import {requestSafePlan} from '../dist/ai/planner-client.mjs';
import {workload,basePrefs} from './optimization-workload.mjs';
const listen=async s=>{s.listen(0,'127.0.0.1');await once(s,'listening');return 'http://127.0.0.1:'+s.address().port;};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let calls=0,warmups=0,invalid=false;
const fixture=createServer(async(req,res)=>{
  if(req.url==='/api/tags'){res.end(JSON.stringify({models:[{name:DEFAULT_MODEL}]}));return;}
  let body='';for await(const c of req)body+=c;const request=JSON.parse(body);
  if(req.url==='/api/generate'){warmups++;assert.equal(request.keep_alive,'10m');assert.ok(!request.prompt);res.end(JSON.stringify({model:DEFAULT_MODEL,done:true,load_duration:1000000}));return;}
  assert.equal(req.url,'/api/chat');calls++;
  const facts=JSON.parse(request.messages[1].content);
  const plan={days:structuredClone(facts.baselineDays)};
  assert.equal(facts.constraints.days,7);assert.equal(facts.approvedPlaces.length,35);
  if(invalid)plan.days[0][0]=99999;
  const output=JSON.stringify(plan),line=v=>JSON.stringify({model:DEFAULT_MODEL,...v})+'\n';
  res.writeHead(200,{'content-type':'application/x-ndjson'});
  await pause(5);res.write(line({message:{content:output.slice(0,10)},done:false}));
  await pause(2);res.write(line({message:{content:output.slice(10)},done:false}));
  res.end(line({done:true,done_reason:'stop',message:{content:''},prompt_eval_count:1200,eval_count:66,total_duration:8000000,load_duration:1000000,eval_duration:4000000,prompt_eval_duration:3000000}));
});
const upstream=await listen(fixture),items=workload(40);
assert.equal(items.length,100);
const expected=items.map(p=>scorePlan(generate(p),p).quality);
const metrics={},modeRecords={},safety={};
try{
 for(const mode of ['baseline','optimized']){
  const startCalls=calls,startWarmups=warmups;
  const server=createLocalServer({baseUrl:upstream,optimizationMode:mode,warmup:mode==='optimized',allowMock:true,timeoutMs:4000});
  const api=await listen(server);
  try{
   let health;
   for(let i=0;i<20;i++){health=await (await fetch(api+'/health')).json();if(health.status==='ready')break;await pause(20);}
   assert.equal(health.status,'ready');assert.equal(health.mode,'test_fixture');
   const records=[],wall=[];
   for(const [i,prefs] of items.entries()){
    const start=performance.now();
    const res=await fetch(api+'/api/itinerary',{method:'POST',headers:{'content-type':'application/json',accept:'application/x-ndjson'},body:JSON.stringify({preferences:prefs})});
    assert.equal(res.status,200);
    let data,events=[];
    if(res.headers.get('content-type').includes('ndjson')){
     const lines=(await res.text()).trim().split('\n').map(JSON.parse);data=lines.at(-1).payload;events=lines.slice(0,-1);
     assert.equal(lines.at(-1).type,'result');assert.ok(events.every(e=>e.type==='progress'&&typeof e.stage==='string'&&!e.payload));
     assert.equal(events[0].stage,'validated_input');
    }else data=await res.json();
    wall.push(performance.now()-start);
    assert.ok(validPlan(data.plan));assert.equal(data.plan.prefs.date,prefs.date);
    assert.ok(data.metrics.quality.quality>=expected[i]-1e-9);
    records.push(data.metrics);
   }
   metrics[mode]={...summarizeLocal(records),client_p95_ms:percentile(wall,95),warmup:health.warmup,
      simulated_model_calls:calls-startCalls,warmup_calls:warmups-startWarmups};
   modeRecords[mode]=records;
   if(mode==='optimized'){
    const originalFetch=globalThis.fetch,progress=[];
    try{
      globalThis.fetch=(url,opts)=>originalFetch(typeof url==='string'&&url.startsWith('/')?api+url:url,opts);
      const ui=await requestSafePlan({endpoint:'/api/itinerary',preferences:items[0],onProgress:s=>progress.push(s)});
      assert.ok(validPlan(ui.plan));assert.ok(progress.includes('validated_input')&&progress.includes('cache_hit'));
      safety.browser_progress_and_validated_final='pass';
    }finally{globalThis.fetch=originalFetch;}
    const p=items.find(x=>scorePlan(generate(x),x).quality<100-1e-9);
    // Force earlier fixture cache invalidation via a global (non-date) change or distinct new server.
    const other=createLocalServer({baseUrl:upstream,optimizationMode:'optimized',allowMock:true,timeoutMs:4000});const fresh=await listen(other);
    try{invalid=true;
      const call=async()=> (await fetch(fresh+'/api/itinerary',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({preferences:p})})).json();
      const a=await call(),b=await call();assert.equal(a.trust.mode,'grounded-fallback');assert.equal(a.metrics.reason,'invalid_model_plan');assert.equal(b.metrics.cache_status,'miss');
      assert.ok(validPlan(a.plan));safety.hallucination_rejected_and_not_cached='pass';
      invalid=false;
    }finally{other.closeAllConnections();other.close();}
   }
  }finally{server.closeAllConnections();server.close();}
 }
 const original=generate(basePrefs),id=alternatives(original,1,0)[0].id,updated=replacePlanStop(original,1,0,id);
 assert.ok(updated&&validPlan(updated));assert.notEqual(updated.days[1][0],original.days[1][0]);assert.deepEqual(updated.days.filter((_,i)=>i!==1),original.days.filter((_,i)=>i!==1));assert.equal(replacePlanStop(original,1,0,original.days[0][0]),null);
 safety.single_stop_incremental_validation='pass';
 assert.equal(metrics.baseline.provider_calls,60);assert.equal(metrics.baseline.cache.hits,40);
 assert.equal(metrics.optimized.cache.hits,60);assert.equal(metrics.optimized.date_reuse_requests,20);
 assert.ok(metrics.optimized.provider_calls<metrics.baseline.provider_calls);assert.ok(metrics.optimized.quality.score>=metrics.baseline.quality.score-1e-9);
 assert.equal(metrics.optimized.warmup_calls,1);
 assert.equal(metrics.optimized.quality.hard_pass,100);
 const matched=modeRecords.optimized.findIndex(r=>r.provider_attempted);
 assert.ok(matched>=0);assert.ok(modeRecords.optimized[matched].prompt_bytes<modeRecords.baseline[matched].prompt_bytes);
 console.log(JSON.stringify({status:'passed',scope:'Simulated model transport; actual local HTTP; 5+2ms synthetic model delay; token counts are fixtures.',
    route:'Delhi → Udaipur, seven-day destination planning',workload:'40 unique + 40 exact repeats + 20 date-only changes',
    metrics,matched_prompt_bytes:{baseline:modeRecords.baseline[matched].prompt_bytes,optimized:modeRecords.optimized[matched].prompt_bytes},safety},null,2));
}finally{fixture.closeAllConnections();fixture.close();}
