// AWS SDK defaults to the configured role/profile; credentials are never provided by browser code.
import {BedrockRuntimeClient,ConverseStreamCommand} from '@aws-sdk/client-bedrock-runtime';
export function createBedrockTransport({region}={}){
  const client=new BedrockRuntimeClient({...(region?{region}:{}),maxAttempts:1});
  return (request,signal)=>client.send(new ConverseStreamCommand(request),{abortSignal:signal});
}
