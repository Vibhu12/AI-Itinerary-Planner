// Local-only adapter. Normalizes Ollama NDJSON into the existing shared planner contract.
export const DEFAULT_MODEL='qwen3:4b-instruct-2507-q4_K_M';
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const ms=v=>Number.isFinite(v)&&v>=0?v/1e6:null;
export function localBase(value='http://127.0.0.1:11434'){
  const u=new URL(value);
  if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]','ollama'].includes(u.hostname)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Ollama URL must be a trusted local HTTP origin');
  return u.origin;
}
export function createOllamaTransport({baseUrl,modelId=DEFAULT_MODEL}={}){
  const base=localBase(baseUrl);
  return async function invoke(request,signal){
    if(request.modelId!==modelId)throw Error('model_mismatch');
    const input=request.messages[0].content[0].guardContent.text.text;
    const facts=JSON.parse(input),days=facts.constraints.days,stops=facts.stopsPerDay;
    const format={type:'object',additionalProperties:false,required:['days'],properties:{days:{type:'array',minItems:days,maxItems:days,items:{type:'array',minItems:stops,maxItems:stops,items:{type:'integer',enum:facts.approvedPlaces.map(p=>p.id)}}}}};
    const response=await fetch(base+'/api/chat',{method:'POST',signal,redirect:'error',
      headers:{'content-type':'application/json'},body:JSON.stringify({model:modelId,stream:true,format,think:false,
        keep_alive:'10m',messages:[{role:'system',content:request.system[0].text},{role:'user',content:input}],
        options:{temperature:0,num_predict:request.inferenceConfig.maxTokens,num_ctx:8192}})});
    if(!response.ok||!response.body)throw Error('ollama_http_error');
    return {stream:(async function*(){
      const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
      let buffer='',total=0,done=false;
      function* lineEvents(line){
        if(!line.trim())return;
        if(done)throw Error('unexpected_after_done');
        const obj=JSON.parse(line);
        if(obj.error||obj.model!==modelId)throw Error('ollama_stream_error');
        if(typeof obj.message?.content==='string'&&obj.message.content)yield {contentBlockDelta:{delta:{text:obj.message.content}}};
        if(obj.done===true){
          done=true;
          const input=count(obj.prompt_eval_count),output=count(obj.eval_count),evalMs=ms(obj.eval_duration);
          yield {messageStop:{stopReason:obj.done_reason==='stop'?'end_turn':obj.done_reason==='length'?'max_tokens':'unknown'}};
          yield {metadata:{usage:{inputTokens:input,outputTokens:output,totalTokens:input!==null&&output!==null?input+output:null,
            cacheReadInputTokens:count(obj.prompt_eval_cached_count)},
            metrics:{latencyMs:ms(obj.total_duration)},
            localTelemetry:{load_ms:ms(obj.load_duration),prompt_eval_ms:ms(obj.prompt_eval_duration),decode_ms:evalMs,
              output_tokens_per_second:output!==null&&evalMs>0?output/(evalMs/1000):null}}};
        }
      }
      try{
        while(true){
          const item=await reader.read();if(item.done)break;
          total+=item.value.byteLength;if(total>262144)throw Error('oversized_ndjson');
          buffer+=decoder.decode(item.value,{stream:true});
          let i;while((i=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);yield* lineEvents(line);}
        }
        buffer+=decoder.decode();if(buffer.trim())yield* lineEvents(buffer);
        if(!done)throw Error('missing_final_event');
      }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    })()};
  };
}
export async function modelReady({baseUrl,modelId=DEFAULT_MODEL}={}){
  try{
    const res=await fetch(localBase(baseUrl)+'/api/tags',{signal:AbortSignal.timeout(3000),redirect:'error'});
    if(!res.ok)return false;
    const value=await res.json();return Array.isArray(value.models)&&value.models.some(x=>x.name===modelId||x.model===modelId);
  }catch{return false;}
}

// Preload model weights with no generation. Kept alive by the same server.
export async function warmModel({baseUrl,modelId=DEFAULT_MODEL,timeoutMs=120000}={}){
  const started=performance.now();
  try{
    const response=await fetch(localBase(baseUrl)+'/api/generate',{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(timeoutMs),headers:{'content-type':'application/json'},
      body:JSON.stringify({model:modelId,stream:false,keep_alive:'10m'})});
    if(!response.ok)throw Error('warmup_http_error');
    const data=await response.json();
    if(data.done!==true||data.error||data.model!==modelId)throw Error('warmup_failed');
    return {status:'ready',elapsed_ms:performance.now()-started,load_ms:ms(data.load_duration)};
  }catch{return {status:'failed',elapsed_ms:performance.now()-started,load_ms:null};}
}
