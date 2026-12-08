import type { Provider } from './providers';

type NativeProvider = Extract<Provider, 'anthropic' | 'gemini'>;
type Options = { provider: NativeProvider; model: string; system?: string; input: string; schema?: unknown; json?: boolean; webSearch?: boolean; timeout: number };
export class NativeProviderError extends Error { constructor(public status: number) { super('Provider request failed'); } }
export async function nativeGenerate(options: Options) {
 const {provider,model,system,input,schema,json,webSearch,timeout}=options;
 const anthropic=provider==='anthropic';
 const target=anthropic?'https://api.anthropic.com/v1/messages':`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
 const headers:Record<string,string>=anthropic?{'Content-Type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY || '','anthropic-version':'2023-06-01'}:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY || ''};
 const body=anthropic?{model,max_tokens:4096,...(system?{system}:{}),messages:[{role:'user',content:input}],...(schema?{output_config:{format:{type:'json_schema',schema}}}:{}),...(webSearch?{tools:[{type:'web_search_20250305',name:'web_search'}]}:{})}:{contents:[{role:'user',parts:[{text:input}]}],...(system?{systemInstruction:{parts:[{text:system}]}}:{}),...((schema||json)?{generationConfig:{responseMimeType:'application/json',...(schema?{responseJsonSchema:schema}:{})}}:{}),...(webSearch?{tools:[{google_search:{}}]}:{})};
 const response=await fetch(target,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!response.ok)throw new NativeProviderError(response.status);
 const result=await response.json();
 if(anthropic){
  if(!Array.isArray(result.content)||!['end_turn','stop_sequence'].includes(result.stop_reason))throw new Error('Incomplete or refused provider response');
  if(result.content.some((part:{type:string,content?:{type?:string}})=>part.type==='web_search_tool_result' && part.content?.type==='web_search_tool_result_error'))throw new Error('Web search failed');
  let text=''; const annotations:{type:string,url:string,title:string,start_index:number,end_index:number}[]=[];
  for(const part of result.content) if(part.type==='text' && typeof part.text==='string') { const start=text.length; text+=part.text; for(const c of part.citations||[]) if(c.type==='web_search_result_location' && typeof c.url==='string') annotations.push({type:'url_citation',url:c.url,title:c.title||c.url,start_index:start,end_index:text.length}); }
  if(!text)throw new Error('Empty provider response');
  const inputTokens=result.usage?.input_tokens,outputTokens=result.usage?.output_tokens;
  return {text,annotations,searchUsed:result.content.some((part:{type:string,name?:string})=>part.type==='server_tool_use' && part.name==='web_search'),usage:typeof inputTokens==='number'&&typeof outputTokens==='number'?{input_tokens:inputTokens,output_tokens:outputTokens,total_tokens:inputTokens+outputTokens}:null};
 }
 const candidate=result.candidates?.[0];
 if(candidate?.finishReason!=='STOP'||!Array.isArray(candidate.content?.parts))throw new Error('Incomplete or blocked provider response');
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
