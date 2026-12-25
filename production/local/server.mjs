import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {validPrefs} from '../../dist/engine.mjs';
import {validateGroundedPlan} from '../../dist/ai/grounding.mjs';
import {scorePlan} from '../../dist/ai/planner-metrics.mjs';
import {RequestCoordinator} from '../../dist/ai/request-coordinator.mjs';
import {createHybridPlanner} from '../bedrock/src/hybrid-planner.mjs';
import {createOllamaTransport,modelReady,warmModel,DEFAULT_MODEL} from './ollama-transport.mjs';
import {computeRate,metricFor,LocalMetrics} from './metrics.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../dist');
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.svg':'image/svg+xml'};
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(value));};
async function readBody(req){
  if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')throw Error('invalid_content_type');
  const chunks=[];let len=0;for await(const chunk of req){len+=chunk.length;if(len>16384)throw Error('body_too_large');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
const canonical=p=>({city:p.city,days:p.days,group:p.group,pace:p.pace,date:p.date,interests:[...new Set(p.interests)].sort()});
export function createLocalServer({baseUrl,modelId=DEFAULT_MODEL,timeoutMs=120000,cacheTtlMs=600000,metricsPath=null,rate=null,allowMock=false,optimizationMode='baseline',warmup=false}={}){
  if(!['baseline','optimized'].includes(optimizationMode))throw Error('invalid_optimization_mode');
  const optimized=optimizationMode==='optimized';
  const plan=createHybridPlanner({provider:'ollama',modelId,timeoutMs,compactPrompt:optimized,skipPerfect:optimized,invokeStream:createOllamaTransport({baseUrl,modelId})});
  let warmupStatus={status:warmup?'warming':'disabled'};
  const warmupTask=warmup?warmModel({baseUrl,modelId,timeoutMs}).then(value=>{warmupStatus=value;}):Promise.resolve();
  const coordinator=new RequestCoordinator({maxConcurrent:1,timeoutMs:timeoutMs+1000,cacheTtlMs,maxCacheEntries:200});
  const metrics=new LocalMetrics(metricsPath);
  let pending=0;
  const server=createServer(async(req,res)=>{
    const start=performance.now();
    try{
      // Loopback-only host/origin: this is a developer server, not a public multi-user API.
      if(!/^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(req.headers.host??'')||
        (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return json(res,403,{error:'local_only'});
      const path=new URL(req.url,'http://localhost').pathname;
      if(req.method==='GET'&&path==='/health'){
        const ready=await modelReady({baseUrl,modelId});const available=ready&&warmupStatus.status!=='warming';return json(res,available?200:503,{status:available?'ready':ready?'warming':'model_not_ready',model:modelId,mode:allowMock?'test_fixture':'ollama',optimization_mode:optimizationMode,warmup:warmupStatus});
      }
      if(req.method==='GET'&&path==='/api/metrics')return json(res,200,metrics.snapshot());
      if(req.method==='POST'&&path==='/api/itinerary'){
        if(pending>=2)return json(res,429,{error:'server_busy'});
        pending++;
        try{
          let input;try{input=await readBody(req);}catch{return json(res,400,{error:'invalid_json_or_body'});}
          if(!validPrefs(input?.preferences))return json(res,400,{error:'invalid_preferences'});
          const preferences=canonical(input.preferences);
          // The static catalogue does not contain opening dates. Date-only reuse is allowed
          // here, not for live availability/time-dependent constraints. Other changes miss.
          const cachePrefs=optimized?{...preferences,date:''}:preferences;
          const key=JSON.stringify([modelId,optimizationMode,'catalogue-v1',cachePrefs]);let status;
          const stream=optimized&&req.headers.accept==='application/x-ndjson';
          let firstVisibleMs=null;
          const progress=stage=>{if(stream&&!res.destroyed){if(firstVisibleMs===null)firstVisibleMs=performance.now()-start;res.write(JSON.stringify({type:'progress',stage})+'\n');}};
          if(stream){res.writeHead(200,{'content-type':'application/x-ndjson','cache-control':'no-store','x-content-type-options':'nosniff'});progress('validated_input');}
          await warmupTask;
          const cached=await coordinator.run(key,()=>plan(preferences,progress),s=>{status=s;progress('cache_'+s);},r=>
            (r.trust.mode==='grounded-ai'&&Number.isSafeInteger(r.metrics.total_tokens))||(optimized&&r.metrics.reason==='rule_quality_ceiling'));
          const dateReuse=optimized&&status!=='miss'&&cached.plan.prefs.date!==preferences.date;
          // Validate whole plan on every reuse, and never mutate the cached object.
          const result=structuredClone(cached);
          if(dateReuse){result.plan.prefs.date=preferences.date;result.metrics.quality=scorePlan(result.plan,preferences);}
          if(!validateGroundedPlan(result.plan,preferences).ok)throw Error('invalid_cached_plan');
          const event={...metricFor(result,status,performance.now()-start,rate),optimization_mode:optimizationMode,
            date_reuse:dateReuse,first_progress_emitted_ms:firstVisibleMs};
          metrics.add(event);
          const payload={plan:result.plan,trust:result.trust,metrics:event};
          if(stream){res.end(JSON.stringify({type:'result',payload})+'\n');return;}
          return json(res,200,payload);
        }finally{pending--;}
      }
      if(req.method!=='GET')return json(res,405,{error:'method_not_allowed'});
      // Local preview preserves the existing static app; set endpoint only in served HTML.
      const relative=decodeURIComponent(path==='/'?'/index.html':path);
      const file=resolve(root,'.'+relative),type=types[extname(file)];
      if(!file.startsWith(root+sep)||!type)return json(res,404,{error:'not_found'});
      try{
        let content=await readFile(file);
        if(file===resolve(root,'itinerary.html'))content=content.toString().replace('<meta name="planner-api-endpoint" content="">','<meta name="planner-api-endpoint" content="/api/itinerary">');
        res.writeHead(200,{'content-type':type,'x-content-type-options':'nosniff','cache-control':'no-store'});return res.end(content);
      }catch{return json(res,404,{error:'not_found'});}
    }catch{if(!res.headersSent)json(res,500,{error:'local_server_error'});else res.end();}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const port=Number(process.env.PORT||8080);
  const server=createLocalServer({baseUrl:process.env.OLLAMA_BASE_URL,modelId:process.env.OLLAMA_MODEL||DEFAULT_MODEL,
    timeoutMs:Number(process.env.MODEL_TIMEOUT_MS||120000),metricsPath:process.env.METRICS_PATH||null,rate:computeRate(),optimizationMode:process.env.OPTIMIZATION_MODE||'optimized',warmup:process.env.MODEL_WARMUP==='1'});
  server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Local itinerary planner listening on port '+port));
}
