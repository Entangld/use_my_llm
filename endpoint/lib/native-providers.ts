import type { Provider } from './providers';

type NativeProvider = Extract<Provider, 'anthropic' | 'gemini'>;
type Options = { provider: NativeProvider; model: string; system?: string; input: string; fileParts?: Array<{text:string}|{fileId:string;uri:string|null;cache?:boolean}>; schema?: unknown; json?: boolean; webSearch?: boolean; maxOutputTokens?:number; timeout: number; signal?: AbortSignal; onUsage?: (raw:unknown)=>Promise<void> };
export class NativeCompletionError extends Error { constructor(public reason:'output_limit'|'blocked'|'incomplete',message:string){super(message);this.name='NativeCompletionError';} }
export class NativeProviderError extends Error { constructor(public status: number, public providerStatus?: string, public requestId?: string, public providerMessage?: string) { super('Provider request failed'); } }
// Return only recognized diagnostic categories to callers. Provider messages may
// contain private model details, credentials, or user data.
export function publicProviderDiagnostic(message?:string) {
 if(!message)return null;
 if(/schema produces a constraint that has too much branching/i.test(message))return {code:'schema_too_complex',message:'The structured output schema is too complex. Reduce large enums, optional properties, or alternative types and retry.'};
 return null;
}
export async function nativeGenerate(options: Options) {
 const {provider,model,system,input,fileParts,schema,json,webSearch,maxOutputTokens,timeout,signal,onUsage}=options;
 const anthropic=provider==='anthropic';
 const target=anthropic?'https://api.anthropic.com/v1/messages':`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
 const headers:Record<string,string>=anthropic?{'Content-Type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY || '','anthropic-version':'2023-06-01'}:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY || ''};
 if(anthropic && fileParts?.some(part=>'fileId' in part))headers['anthropic-beta']='files-api-2025-04-14';
 const nativeParts=fileParts?.map(part=>'text' in part?(anthropic?{type:'text',text:part.text}:{text:part.text}):(anthropic?{type:'document',source:{type:'file',file_id:part.fileId},...(part.cache?{cache_control:{type:'ephemeral'}}:{})}:{fileData:{mimeType:'application/pdf',fileUri:part.uri}}));
 const body=anthropic?{model,max_tokens:maxOutputTokens??4096,...(system?{system}:{}),messages:[{role:'user',content:nativeParts ?? input}],...(schema?{output_config:{format:{type:'json_schema',schema}}}:{}),...(webSearch?{tools:[{type:'web_search_20250305',name:'web_search'}]}:{})}:{contents:[{role:'user',parts:nativeParts ?? [{text:input}]}],...(system?{systemInstruction:{parts:[{text:system}]}}:{}),...((schema||json||maxOutputTokens)?{generationConfig:{...((schema||json)?{responseMimeType:'application/json'}:{}),...(schema?{responseJsonSchema:schema}:{}),...(maxOutputTokens?{maxOutputTokens}:{})}}:{}),...(webSearch?{tools:[{google_search:{}}]}:{})};
 const response=await fetch(target,{method:'POST',headers,body:JSON.stringify(body),signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),redirect:'error'});
 if(!response.ok){
  let providerStatus:string|undefined;
  let providerMessage:string|undefined;
  try {
   const payload=await response.json();
   const status=payload?.error?.status ?? payload?.error?.type;
   if(typeof status==='string' && /^[A-Za-z_]{1,64}$/.test(status))providerStatus=status;
   if(typeof payload?.error?.message==='string'){
    providerMessage=payload.error.message.slice(0,2000).replace(/https?:\/\/[^\s"']+/gi,'[URL redacted]').replace(/Bearer\s+[^\s"']+/gi,'Bearer [redacted]').replace(/(?:sk-|AIza)[A-Za-z0-9_-]+/g,'[redacted]');
    for(const key of ['OPENAI_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY']){const secret=process.env[key];if(secret && providerMessage)providerMessage=providerMessage.replaceAll(secret,'[redacted]');}
   }
  } catch { /* Provider returned a non-JSON error response. */ }
  const id=response.headers.get('x-request-id') ?? response.headers.get('request-id');
  const requestId=id && /^[A-Za-z0-9_-]{1,200}$/.test(id)?id:undefined;
  throw new NativeProviderError(response.status,providerStatus,requestId,providerMessage);
 }
 const result=await response.json();
 if(onUsage)await onUsage(result);
 if(anthropic){
  if(!Array.isArray(result.content)||!['end_turn','stop_sequence'].includes(result.stop_reason))throw new NativeCompletionError(result.stop_reason==='max_tokens'?'output_limit':result.stop_reason==='refusal'?'blocked':'incomplete','Incomplete or refused provider response');
  if(result.content.some((part:{type:string,content?:{type?:string}})=>part.type==='web_search_tool_result' && part.content?.type==='web_search_tool_result_error'))throw new Error('Web search failed');
  let text=''; const annotations:{type:string,url:string,title:string,start_index:number,end_index:number}[]=[];
  for(const part of result.content) if(part.type==='text' && typeof part.text==='string') { const start=text.length; text+=part.text; for(const c of part.citations||[]) if(c.type==='web_search_result_location' && typeof c.url==='string') annotations.push({type:'url_citation',url:c.url,title:c.title||c.url,start_index:start,end_index:text.length}); }
  if(!text)throw new Error('Empty provider response');
  const inputTokens=result.usage?.input_tokens,outputTokens=result.usage?.output_tokens;
  return {text,annotations,searchUsed:result.content.some((part:{type:string,name?:string})=>part.type==='server_tool_use' && part.name==='web_search'),usage:typeof inputTokens==='number'&&typeof outputTokens==='number'?{input_tokens:inputTokens,output_tokens:outputTokens,total_tokens:inputTokens+outputTokens}:null};
 }
 const candidate=result.candidates?.[0];
 if(candidate?.finishReason!=='STOP'||!Array.isArray(candidate.content?.parts))throw new NativeCompletionError(candidate?.finishReason==='MAX_TOKENS'?'output_limit':['SAFETY','PROHIBITED_CONTENT','BLOCKLIST'].includes(candidate?.finishReason)||result.promptFeedback?.blockReason?'blocked':'incomplete','Incomplete or blocked provider response');
 const text=candidate.content.parts.filter((part:{text?:unknown;thought?:boolean})=>typeof part.text==='string'&&!part.thought).map((part:{text:string})=>part.text).join('');
 if(!text)throw new Error('Empty provider response');
 const annotations:{type:string,url:string,title:string,start_index:number,end_index:number}[]=[];
 const chunks=candidate.groundingMetadata?.groundingChunks||[];
 const bytes=Buffer.from(text,'utf8');
 for(const support of candidate.groundingMetadata?.groundingSupports||[]) {
  const start=support.segment?.startIndex??0,end=support.segment?.endIndex;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>bytes.length)continue;
  for(const index of support.groundingChunkIndices||[]) {const web=chunks[index]?.web;if(typeof web?.uri==='string')annotations.push({type:'url_citation',url:web.uri,title:web.title||web.uri,start_index:bytes.subarray(0,start).toString('utf8').length,end_index:bytes.subarray(0,end).toString('utf8').length});}
 }
 const usage=result.usageMetadata;
 return {text,annotations,searchUsed:!!candidate.groundingMetadata?.webSearchQueries?.length,usage:typeof usage?.promptTokenCount==='number'&&typeof usage?.candidatesTokenCount==='number'?{input_tokens:usage.promptTokenCount,output_tokens:usage.candidatesTokenCount,total_tokens:usage.totalTokenCount??(usage.promptTokenCount+usage.candidatesTokenCount)}:null};
}
