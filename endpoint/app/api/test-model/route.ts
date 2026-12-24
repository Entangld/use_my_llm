import { isAdmin } from '../../../lib/auth';
import { available, ollamaChatUrl, type Provider } from '../../../lib/providers';
import { nativeGenerate, NativeProviderError } from '../../../lib/native-providers';
import { generateImage, imageMime } from '../../../lib/image-generation';
import { withTrackedUsage } from '../../../lib/cost-tracking';

export const maxDuration = 150;
const schema = { type:'object', properties:{ answer:{type:'string'}, source_url:{type:'string'} }, required:['answer','source_url'], additionalProperties:false };
function httpUrl(value:unknown): value is string { if(typeof value!=='string')return false; try {return ['http:','https:'].includes(new URL(value).protocol)}catch{return false} }
const answerSchema = { type:'object', properties:{ answer:{type:'string'} }, required:['answer'], additionalProperties:false };

export async function POST(req:Request) {
 if(!await isAdmin(req.headers)) return Response.json({error:'Unauthorized'},{status:401});
 let body:Record<string,unknown>;
 try { const parsed=await req.json(); if(!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw Error(); body=parsed; } catch {return Response.json({error:'Expected a JSON object'},{status:400});}
 const {provider,model,structuredOutputs,webSearch,prompt}=body;
 const operation=body.usagePurpose==='price_lookup'?'price_lookup':body.usagePurpose==='model_validation'?'model_validation':'model_test';
 const providerTimeout=operation==='price_lookup'?120_000:50_000;
 if(body.kind==='image') {
  if(!['openai','gemini'].includes(provider as string)||typeof model!=='string'||!model.trim()||model.length>200||/[\r\n\0]/.test(model)||typeof prompt!=='string'||!prompt.trim()||prompt.length>10000)return Response.json({error:'Choose an image provider, model and prompt.'},{status:400});
  if(!available(provider as Provider))return Response.json({error:'This provider is not configured.'},{status:400});
  try {const image=await withTrackedUsage({provider:provider as string,model:model.trim(),operation,kind:'image'},record=>generateImage(provider as 'openai'|'gemini',model.trim(),prompt,record));return Response.json({passed:true,detail:'The model returned an image.',image,mimeType:imageMime(image)})}catch{return Response.json({error:'The image model test failed. Check the model and provider configuration.'},{status:502})}
 }
 if(!['openai','ollama','anthropic','gemini'].includes(provider as string) || typeof model!=='string' || !model.trim() || model.length>200 || /[\r\n\0]/.test(model) || typeof structuredOutputs!=='boolean' || typeof webSearch!=='boolean') return Response.json({error:'Choose a provider, model and test options.'},{status:400});
 if(!available(provider as Provider))return Response.json({error:'This provider is not configured.'},{status:400});
 if(provider==='ollama' && webSearch)return Response.json({error:'Web search is not supported for Ollama.'},{status:400});
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>10000)return Response.json({error:'Enter a prompt of at most 10,000 characters.'},{status:400});
 const selectedSchema=webSearch?schema:answerSchema;
 try {
  let output='',links:string[]=[];
  if(provider==='anthropic'||provider==='gemini') {
   const result=await withTrackedUsage({provider,model:model.trim(),operation,search:webSearch},record=>nativeGenerate({provider,model:model.trim(),input:prompt,schema:structuredOutputs?selectedSchema:undefined,webSearch,timeout:providerTimeout,onUsage:record}));
   output=result.text;links=result.annotations.map(a=>a.url);
  } else {
   const openai=provider==='openai';
   const payload=openai?{model:model.trim(),input:prompt,store:false,...(webSearch?{tools:[{type:'web_search'}]}:{}),...(structuredOutputs?{text:{format:{type:'json_schema',name:'model_test',strict:true,schema:selectedSchema}}}:{})}:{model:model.trim(),stream:false,messages:[{role:'user',content:prompt}],...(structuredOutputs?{format:selectedSchema}:{})};
   const {response,data}=await withTrackedUsage({provider:provider as string,model:model.trim(),operation,search:webSearch},async record=>{const response=await fetch(openai?'https://api.openai.com/v1/responses':ollamaChatUrl(),{method:'POST',headers:{'Content-Type':'application/json',...(openai?{Authorization:'Bearer '+process.env.OPENAI_API_KEY}:{})},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(providerTimeout)});const data=response.ok?await response.json():null;if(data)await record(data);return {response,data};});
   if(!response.ok){
    const message=!openai && response.status===404?'Ollama returned HTTP 404. Check that the model is installed and OLLAMA_BASE_URL points to the Ollama server.':!openai && (response.status===401||response.status===403)?`Ollama returned HTTP ${response.status}. Check access to the server.`:!openai?`Ollama returned HTTP ${response.status}. Check the model name and server configuration.`:`Provider returned HTTP ${response.status}. Check the model and selected capabilities.`;
    return Response.json({error:message},{status:502});
   }
   if(openai){if(data.status!=='completed'||!Array.isArray(data.output))throw Error('Incomplete response');const parts=data.output.flatMap((item:{type:string,content?:Array<{type:string,text?:string,annotations?:Array<{url?:string}>}>})=>item.type==='message'?(item.content||[]).filter(p=>p.type==='output_text'):[]);output=parts.map((p:{text?:string})=>p.text||'').join('');links=parts.flatMap((p:{annotations?:Array<{url?:string}>})=>(p.annotations||[]).map(a=>a.url).filter(Boolean));}
   else {if(data.done!==true||typeof data.message?.content!=='string')throw Error('Incomplete response');output=data.message.content;}
  }
  if(!output.trim())throw Error('Empty response');
  if(structuredOutputs){try{JSON.parse(output)}catch{return Response.json({passed:false,detail:'The model did not return valid JSON.',output})}}
  const textUrls=(output.match(/https?:\/\/[^\s"<>\\]+/gi)||[]).map(url=>url.replace(/[),.;!?]+$/,''));
  links=Array.from(new Set([...links,...textUrls].filter(httpUrl)));
  if(webSearch && !links.length)return Response.json({passed:false,detail:'No web links were found in the response.',output});
  return Response.json({passed:true,detail:structuredOutputs && webSearch?'The response is valid JSON and includes web links.':structuredOutputs?'The response is valid JSON.':webSearch?'The response includes web links.':'The model returned a nonempty response.',output,links});
 } catch(error) {
  const cause=error instanceof Error && error.cause && typeof error.cause==='object' ? error.cause as {code?:unknown} : null;
  const code=typeof cause?.code==='string'?cause.code:'';
  let message=error instanceof NativeProviderError?`Provider returned HTTP ${error.status}. Check the model and selected capabilities.`:error instanceof Error&&error.name==='TimeoutError'?'The model request timed out.':'The model did not return a complete usable response.';
  if(provider==='ollama') {
   if(error instanceof Error&&error.message==='Invalid Ollama server URL')message='OLLAMA_BASE_URL is invalid. Use an HTTP or HTTPS server URL without credentials, query parameters, or a fragment.';
   else if(error instanceof Error&&error.name==='TimeoutError')message='The Ollama request timed out. Check that the server is reachable and the model has finished loading.';
   else if(['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','ECONNRESET','UND_ERR_CONNECT_TIMEOUT'].includes(code)||error instanceof TypeError)message='Could not connect to Ollama. Check OLLAMA_BASE_URL and ensure the server is reachable from this deployment. On Vercel, localhost refers to Vercel, not your computer.';
  }
  return Response.json({error:message},{status:502});
 }
}
