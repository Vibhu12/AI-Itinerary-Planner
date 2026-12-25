// Simulated model only. Real HTTP, NDJSON parsing, server cache and metrics.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalServer} from '../production/local/server.mjs';
import {DEFAULT_MODEL,localBase} from '../production/local/ollama-transport.mjs';
import {summarizeLocal,LocalMetrics,metricFor,computeRate} from '../production/local/metrics.mjs';
import {validPlan} from '../dist/engine.mjs';
const listen=async s=>{s.listen(0,'127.0.0.1');await once(s,'listening');return 'http://127.0.0.1:'+s.address().port;};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let calls=0,mode='valid';
const fixture=createServer(async(req,res)=>{
  if(req.url==='/api/tags'){res.end(JSON.stringify({models:[{name:DEFAULT_MODEL}]}));return;}
  assert.equal(req.url,'/api/chat');calls++;
  let body='';for await(const c of req)body+=c;
  const request=JSON.parse(body),input=JSON.parse(request.messages[1].content);
  assert.equal(request.model,DEFAULT_MODEL);assert.equal(request.stream,true);assert.equal(request.think,false);
  assert.equal(request.format.properties.days.minItems,7);assert.equal(input.approvedPlaces.length,35);
  const value={days:structuredClone(input.baselineDays)};
  if(mode==='hallucination')value.days[0][0]=99999;
  if(mode==='duplicate')value.days[0][0]=value.days[0][1];
  if(mode==='regression')[value.days[0][0],value.days[1][0]]=[value.days[1][0],value.days[0][0]];
  if(mode==='wrong_length')value.days.pop();
  if(mode==='extra_key')value.extra='untrusted';
  const text=mode==='invalid_json'?'not JSON':JSON.stringify(value);
  const line=o=>JSON.stringify({model:DEFAULT_MODEL,...o})+'\n';
  res.writeHead(200,{'content-type':'application/x-ndjson'});
  await delay(5);
  const first=line({message:{content:text.slice(0,10)},done:false});
  res.write(first.slice(0,11));res.write(first.slice(11));await delay(2);
  res.write(line({message:{content:text.slice(10)},done:false}));
  if(mode==='truncated'){res.end();return;}
  res.end(line({message:{content:''},done:true,done_reason:mode==='length'?'length':'stop',
    ...(mode==='missing_usage'?{}:{prompt_eval_count:1200,eval_count:66}),
    total_duration:8000000,load_duration:1000000,prompt_eval_duration:3000000,eval_duration:4000000}));
});
const dir=mkdtempSync(join(tmpdir(),'ollama-metric-')),path=join(dir,'metrics.json');
const baseUrl=await listen(fixture);
const server=createLocalServer({baseUrl,timeoutMs:4000,metricsPath:path,rate:null,allowMock:true});
const api=await listen(server);
const prefs={city:'udaipur',days:7,group:'family',pace:'balanced',interests:['culture','food','outdoors'],date:'2027-02-09'};
const send=async(p,headers={})=>{const response=await fetch(api+'/api/itinerary',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({preferences:p})});return {status:response.status,body:await response.json()};};
const records=[],cases={};
try{
  assert.throws(()=>localBase('http://example.org:11434'));
  assert.equal((await (await fetch(api+'/health')).json()).mode,'test_fixture');
  assert.ok((await (await fetch(api+'/itinerary.html')).text()).includes('content="/api/itinerary"'));
  const variants=[];
  for(const group of ['family','couple','solo','friends'])for(let i=0;i<16;i++)variants.push({...prefs,group,interests:['culture','food','outdoors','shopping'].filter((_,j)=>i&(1<<j))});
  for(const p of [...variants.slice(0,40),...Array.from({length:60},(_,i)=>variants[i%40])]){
    const {status,body}=await send(p);assert.equal(status,200);assert.equal(body.trust.mode,'grounded-ai');assert.ok(validPlan(body.plan));assert.ok(body.metrics.quality.quality>=body.metrics.baseline_quality);records.push(body.metrics);
  }
  assert.equal(calls,40);
  assert.equal(records.filter(r=>r.cache_status==='hit').length,60);
  assert.equal(records.reduce((s,r)=>s+r.total_tokens,0),50640);
  assert.equal(records[0].compute_cost_estimate_usd,null);assert.equal(records[0].cache_read_input_tokens,null);
  assert.equal(records[40].total_tokens,0);assert.equal(records[40].provider_attempted,false);
  const coalesced=await Promise.all([send({...prefs,date:'2028-01-01'}),send({...prefs,date:'2028-01-01'})]);
  assert.deepEqual(coalesced.map(r=>r.body.metrics.cache_status).sort(),['coalesced','miss']);assert.equal(coalesced.map(r=>r.body.metrics.total_tokens).reduce((a,b)=>a+b,0),1266);
  cases.coalesced='pass';
  for(const [i,kind] of ['hallucination','duplicate','regression','wrong_length','extra_key','invalid_json','truncated','length','missing_usage'].entries()){
    mode=kind;const p={...prefs,date:'2028-02-'+String(i+1).padStart(2,'0')};
    const a=await send(p);assert.equal(a.status,200);assert.ok(validPlan(a.body.plan));
    assert.equal(a.body.trust.mode,kind==='missing_usage'?'grounded-ai':'grounded-fallback',kind);
    assert.ok(a.body.metrics.quality.quality>=a.body.metrics.baseline_quality);const before=calls;
    await send(p);assert.equal(calls,before+1,'fallback or missing usage must not be cached');
    cases[kind]='pass';
  }
  assert.equal((await send({...prefs,days:99})).status,400);
  assert.equal((await send(prefs,{origin:'https://other.example'})).status,403);
  assert.equal(computeRate({LOCAL_COMPUTE_USD_PER_HOUR:'0.36'}),0.36);
  const priced=metricFor({metrics:{...records[0],latency_ms:10000},trust:{mode:'grounded-ai'}},'miss',10001,0.36);
  assert.ok(Math.abs(priced.compute_cost_estimate_usd-0.001)<1e-12);
  cases.compute_cost_formula='pass';cases.invalid_input='pass';cases.cross_origin='pass';cases.local_ui_endpoint='pass';
  const all=await (await fetch(api+'/api/metrics')).json();assert.equal(all.requests,120);assert.equal(all.persistence_ok,true);
  assert.equal(new LocalMetrics(path).snapshot().requests,120);
  const raw=readFileSync(path,'utf8');assert.ok(!raw.includes('udaipur')&&!raw.includes('approvedPlaces')&&!raw.includes('2028-02-'));
  cases.anonymous_persistence='pass';
  console.log(JSON.stringify({status:'passed',mode:'HTTP fixture; NOT actual LLM inference',route:'Delhi → Udaipur; seven-day destination plan',workload: '40 distinct requests + 60 exact repeats',benchmark:summarizeLocal(records),additional_tests:cases},null,2));
}finally{server.closeAllConnections();fixture.closeAllConnections();server.close();fixture.close();rmSync(dir,{recursive:true,force:true});}
