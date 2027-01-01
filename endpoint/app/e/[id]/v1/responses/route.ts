import { randomUUID } from 'node:crypto';
import { accessibleFiles, readyFiles, parseFileInput, providerFile } from '../../../../../lib/context-access';
import { resolveFileModel } from '../../../../../lib/file-model';
import { authorize, cors, originAllowed } from '../../../../../lib/common';
import { pool } from '../../../../../lib/db';
import { getSettings } from '../../../../../lib/settings';
import { createLog, updateLog, finishLog as finishActivity, applyViolation, screen, providerFailure, ProviderFailure } from '../../../../../lib/screening';
import { available, ollamaChatUrl } from '../../../../../lib/providers';
import { nativeGenerate, NativeProviderError, publicProviderDiagnostic } from '../../../../../lib/native-providers';
import {readOpenAIStream,readOllamaStream} from '../../../../../lib/provider-stream';
import { withTrackedUsage } from '../../../../../lib/cost-tracking';
import { selectMapPages, selectDomainPages, uploadSelectedPages } from '../../../../../lib/context-map';
import { deleteContextFromProvider } from '../../../../../lib/context-providers';
import type { ContextProvider } from '../../../../../lib/context-files';
import type { FileMapUsage } from '../../../../../lib/file-map-usage';
type Context={params:Promise<{id:string}>};
export const maxDuration=300;
// Leave time inside Vercel's 300-second limit to record and return a timeout.
const REQUEST_BUDGET_MS=270_000;
class FileModelConflict extends Error {}
const fail=(message:string,status:number,headers:HeadersInit={})=>Response.json({error:{message,type:status===401?'authentication_error':'invalid_request_error'}},{status,headers});
async function allowedCors(req:Request,id:string) {
 const origin=req.headers.get('origin');
 if(!origin)return {};
 const {rows}=await pool.query('SELECT domain FROM uml_endpoints WHERE id=$1 AND revoked=false',[id]);
 return rows[0]&&originAllowed(origin,rows[0].domain)?cors(req):{};
}
export async function OPTIONS(req:Request,{params}:Context) {
 const {id}=await params;const origin=req.headers.get('origin');if(!origin)return fail('Origin required',403);
 const {rows}=await pool.query('SELECT domain FROM uml_endpoints WHERE id=$1 AND revoked=false',[id]);
 if(!rows[0]||!originAllowed(origin,rows[0].domain))return fail('Origin not allowed',403);
 return new Response(null,{status:204,headers:{...cors(req),'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Stainless-Lang, X-Stainless-Package-Version, X-Stainless-OS, X-Stainless-Arch, X-Stainless-Runtime, X-Stainless-Runtime-Version, X-Stainless-Retry-Count, X-Stainless-Timeout'}});
}
export async function GET(req:Request,{params}:Context){const {id}=await params;const endpoint=await authorize(id,req,true);if(!endpoint)return fail('Invalid key or origin',401,await allowedCors(req,id));if(endpoint.paused)return fail('Endpoint is paused',503,cors(req));return Response.json({object:'capabilities',model:'private',capabilities:{structured_outputs:endpoint.structured_outputs===true,web_search:endpoint.execution_provider!=='ollama'&&endpoint.web_search===true,image_generation:!!(endpoint.image_provider&&endpoint.image_model),function_calling:false,image_inputs:false,file_inputs:endpoint.file_access!=='none' && endpoint.execution_provider!=='ollama'}}, {headers:cors(req)})}
export async function POST(req:Request,{params}:Context){
 const deadline=Date.now()+REQUEST_BUDGET_MS;
 const {id}=await params, endpoint=await authorize(id,req,true); if(!endpoint)return fail('Invalid key or origin',401,await allowedCors(req,id));
 if(endpoint.paused)return fail('Endpoint is paused',503,cors(req));
 const headers=cors(req);let body:Record<string,unknown>;
 try {body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return fail('Expected a JSON object',400,headers)}
 const shared=await getSettings();
 if (!endpoint.execution_provider || !endpoint.execution_model || endpoint.structured_outputs === null || endpoint.web_search === null) return fail('Endpoint execution settings are not configured',503,headers);
 const settings={...shared, terms:endpoint.terms ?? '', termsVersion:endpoint.terms_version, executionProvider:endpoint.execution_provider, executionModel:endpoint.execution_model, structuredOutputs:endpoint.structured_outputs, webSearch:endpoint.web_search};
 const logId=await createLog(endpoint,body,settings);
 const startedAt=Date.now();let stage='initialization';
 const trace=(event:string,extra:Record<string,unknown>={})=>console.info('Responses lifecycle',JSON.stringify({logId,stage,event,elapsed_ms:Date.now()-startedAt,...extra}));
 const finishLog=async(logId:string,status:'succeeded'|'failed',reason:string|null=null)=>{trace('activity_update_started',{status});await finishActivity(logId,status,reason);trace('activity_update_completed',{status});};
 const aborted=()=>trace('client_request_aborted');
 req.signal.addEventListener('abort',aborted,{once:true});
 if(req.signal.aborted)aborted();
 const heartbeat=setInterval(()=>trace('still_processing'),30000);
 trace('started',{provider:settings.executionProvider,model:settings.executionModel,guard_provider:settings.guardProvider,guard_model:settings.guardModel});
 try {
 if(!settings.terms.trim() || !settings.termsVersion){const reason='Usage terms are not configured; request blocked';await updateLog(logId,'guard_error',reason);await finishLog(logId,'failed',reason);return fail('Endpoint is not ready; contact the endpoint owner',503,headers)}
 stage='request_validation';
 const allowed=['model','input','instructions','text','stream','store','tools','tool_choice'];
 if(Object.keys(body).some(k=>!allowed.includes(k)) || (body.stream!==undefined&&typeof body.stream!=='boolean') || (body.store!==undefined && body.store!==false)){const reason='Unsupported Responses API feature';await finishLog(logId,'failed',reason);return fail(reason,400,headers)}
 const parts=parseFileInput(body.input);
 if(!parts||(body.instructions!==undefined&&typeof body.instructions!=='string')){const reason='Unsupported input; use text and authorized file IDs';await finishLog(logId,'failed',reason);return fail(reason,400,headers)}
 const fileIds=[...new Set(parts.flatMap(part=>part.type==='input_file'?[part.file_id]:[]))];
 if(fileIds.length){const files=await readyFiles(fileIds);if(endpoint.file_access==='none'||endpoint.execution_provider==='ollama'||files.length!==fileIds.length||parts.reduce((sum,part)=>sum+(part.type==='input_file'?(files.find(file=>file.id===part.file_id)?.size_bytes??0):0),0)>=50000000){const reason='File inputs are disabled, files are unavailable, or the 50 MB total limit is exceeded';await finishLog(logId,'failed',reason);return fail(reason,400,headers)}}
 let assignments: {file_id:string;provider:string;model:string;threshold_percent:number|null}[]=[];
 if(fileIds.length){
  const accessible=await accessibleFiles(id,endpoint.file_access,fileIds);
  if(accessible.length!==fileIds.length){const reason='Files are unavailable';await finishLog(logId,'failed',reason);return fail(reason,403,headers)}
  assignments=(await pool.query('SELECT file_id,provider,model,threshold_percent FROM uml_context_file_models WHERE file_id=ANY($1::uuid[])',[fileIds])).rows;
 }
 let format:unknown=undefined;const text=body.text as {format?:{type?:string,schema?:unknown}}|undefined;
 if(text?.format && text.format.type!=='text' && !settings.structuredOutputs){const reason='Structured outputs are not enabled';await finishLog(logId,'failed',reason);return fail(reason,400,headers)}
 if(text?.format){if(text.format.type==='json_schema'&&text.format.schema)format=text.format.schema;else if(text.format.type==='json_object')format='json';else if(text.format.type!=='text'){await finishLog(logId,'failed','Unsupported output format');return fail('Unsupported output format',400,headers)}}
 const tools = body.tools;
 if(tools!==undefined) {
  const validTools=Array.isArray(tools) && tools.length===1 && tools.every(t=>t && typeof t==='object' && !Array.isArray(t) && Object.keys(t).length===1 && ['web_search','web_search_preview'].includes(t.type));
  if(!validTools || settings.executionProvider==='ollama' || !settings.webSearch){
   const reason='Web search is not enabled or the requested tool is unsupported';await finishLog(logId,'failed',reason);return fail(reason,400,headers);
  }
 }
 const choice=body.tool_choice;
 const choiceObject=choice && typeof choice==='object' && !Array.isArray(choice) ? choice as Record<string,unknown> : null;
 const validChoice=(typeof choice==='string' && ['auto','required','none'].includes(choice)) ||
  (!!choiceObject && Object.keys(choiceObject).length===1 && ['web_search','web_search_preview'].includes(choiceObject.type as string) && Array.isArray(tools) && tools.some((tool:{type:string})=>tool.type===choiceObject.type));
 if(choice!==undefined && (!tools || !validChoice)){
  const reason='Unsupported tool choice';await finishLog(logId,'failed',reason);return fail(reason,400,headers);
 }
 if(!available(settings.guardProvider)){await updateLog(logId,'guard_error','Guard provider is not configured');await finishLog(logId,'failed','Guard provider is not configured');return fail('Screening unavailable; request blocked',503,headers)}
  stage='file_preparation';trace('file_preparation_started',{file_count:fileIds.length});
  const mapModel=settings.executionModel;
  const maps=fileIds.length?(await pool.query("SELECT file_id,provider,model,page_count,map_type FROM uml_context_maps WHERE file_id=ANY($1::uuid[]) AND status='ready' AND enabled=true",[fileIds])).rows:[];
  if(fileIds.length){const latest=await authorize(id,req,true);if(latest?.paused){await finishLog(logId,'failed','Endpoint paused before provider request');return fail('Endpoint is paused',503,headers)}if(!latest||latest.file_access!==endpoint.file_access||latest.terms_version!==endpoint.terms_version||latest.execution_provider!==endpoint.execution_provider||latest.execution_model!==endpoint.execution_model){await finishLog(logId,'failed','Endpoint or file access changed before provider request');return fail('Endpoint or file access changed; retry the request',409,headers)}}
  trace('file_preparation_completed',{file_count:fileIds.length});
  const remaining=deadline-Date.now();
  if(remaining<=0){await finishLog(logId,'failed','Request timed out before model execution');return Response.json({error:{message:'Request timed out before model execution',type:'api_error',code:'request_timeout',request_id:logId}},{status:504,headers});}
  const controller=new AbortController();
  const deadlineSignal=AbortSignal.timeout(remaining);
  const signal=AbortSignal.any([controller.signal,deadlineSignal,req.signal]);
  const streaming=body.stream===true;
  let releaseGate!:(allowed:boolean)=>void;const gate=new Promise<boolean>(resolve=>{releaseGate=resolve});
  let sendDelta:(text:string)=>Promise<void>=async()=>{};
  let sendRefusal:(text:string)=>Promise<void>=async()=>{};
  let streamHandedOff=false;
  const onText=async(text:string)=>{if(!await gate)throw new DOMException('Request rejected','AbortError');signal.throwIfAborted();await sendDelta(text);};
  const onRefusal=async(text:string)=>{if(!await gate)throw new DOMException('Request rejected','AbortError');signal.throwIfAborted();await sendRefusal(text);};
  stage='guard_and_provider';trace('guard_started');
  const accessTask=(fileIds.length?accessibleFiles(id,endpoint.file_access,fileIds):Promise.resolve([])).then(files=>{
   const allowed=files.length===fileIds.length;trace('file_access_checked',{allowed,file_count:fileIds.length});
   if(!allowed)controller.abort();return {ok:true as const,allowed,files};
  },error=>{controller.abort();trace('file_access_check_failed');return {ok:false as const,error};});
  const guardTask=(async()=>{
   if(available(settings.guardProvider))await pool.query('UPDATE uml_logs SET guard_model=$2, guard_provider=$3 WHERE id=$1',[logId,settings.guardModel,settings.guardProvider]);
   return screen(body,settings,logId,deadlineSignal);
  })().then(verdict=>{trace('guard_completed',{verdict:verdict.verdict});if(verdict.verdict==='violation')controller.abort();return {ok:true as const,verdict};},error=>{controller.abort();return {ok:false as const,error};});
  const executionTask=(async()=>{
   signal.throwIfAborted();
   const effectiveRefs=new Map<string,{fileId:string;uri:string|null}>();const selectedPages=new Map<string,number[]>();const temporary:{provider:ContextProvider;fileId:string}[]=[];const fileMapUsage:FileMapUsage[]=[];
   try {
    if(maps.length && settings.executionProvider!=='ollama') {
     const access=await accessTask;
     if(!access.ok||!access.allowed)throw Error('Page selection not authorized');
     const current=await authorize(id,req);
     if(!current||current.terms_version!==endpoint.terms_version||current.file_access!==endpoint.file_access||current.execution_provider!==endpoint.execution_provider||current.execution_model!==endpoint.execution_model)throw Error('Endpoint changed before page selection');
     const question=[typeof body.instructions==='string'?body.instructions:'',...parts.filter(part=>part.type==='input_text').map(part=>part.text)].filter(Boolean).join('\n');
     for(const map of maps) {
      signal.throwIfAborted();
      if(!question.trim())continue;
      let chosen:number[];
      if((map.map_type==='domain'||map.map_type==='domain_v2')) {
       const domains=await pool.query('SELECT name,start_page,end_page,topics FROM uml_context_map_domains WHERE file_id=$1 ORDER BY start_page',[map.file_id]);
       chosen=await selectDomainPages(settings.executionProvider as ContextProvider,mapModel,question,domains.rows,map.page_count,logId,signal);
      } else {
       const entries=await pool.query('SELECT page,info FROM uml_context_map_pages WHERE file_id=$1 ORDER BY page',[map.file_id]);
       if(entries.rowCount!==map.page_count)throw Error('Page map is incomplete');
       chosen=await selectMapPages(settings.executionProvider as ContextProvider,mapModel,question,entries.rows,logId,signal);
      }
      trace('page_selection_completed',{file_id:map.file_id,selected_pages:chosen.length,total_pages:map.page_count});
      const usedWhole=!chosen.length||chosen.length===map.page_count;
      fileMapUsage.push({fileId:map.file_id,filename:access.files.find(file=>file.id===map.file_id)?.filename??map.file_id,selectedPages:usedWhole?map.page_count:chosen.length,totalPages:map.page_count,usedWhole});
      if(!chosen.length||chosen.length===map.page_count)continue;
      selectedPages.set(map.file_id,chosen);
     }
    }
   if(maps.length) {const latest=await authorize(id,req);if(!latest||latest.terms_version!==endpoint.terms_version||latest.file_access!==endpoint.file_access||latest.execution_provider!==endpoint.execution_provider||latest.execution_model!==endpoint.execution_model||latest.structured_outputs!==endpoint.structured_outputs||latest.web_search!==endpoint.web_search)throw Error('Endpoint changed during page selection');}
   const usage=new Map(fileMapUsage.map(item=>[item.fileId,item.selectedPages/item.totalPages*100]));
   const current=fileIds.length?(await pool.query('SELECT file_id,provider,model,threshold_percent FROM uml_context_file_models WHERE file_id=ANY($1::uuid[])',[fileIds])).rows:[];
   const signature=(rows:typeof assignments)=>JSON.stringify([...rows].sort((a,b)=>a.file_id.localeCompare(b.file_id)));
   if(signature(current)!==signature(assignments))throw new FileModelConflict('File settings changed; retry the request');
   const selected=resolveFileModel(assignments,usage,{provider:settings.executionProvider,model:mapModel},fileIds);
   settings.executionProvider=selected.provider as typeof settings.executionProvider;settings.executionModel=selected.model;
   const model=settings.executionModel;
   if(!available(settings.executionProvider))throw new FileModelConflict('The selected file model is unavailable; contact the endpoint owner.');
   if(settings.executionProvider==='anthropic' && format==='json')throw new FileModelConflict('The selected file model cannot use this output format.');
   if((settings.executionProvider==='anthropic'||settings.executionProvider==='gemini') && tools && choice!==undefined && choice!=='auto' && choice!=='none')throw new FileModelConflict('The selected file model cannot use this tool choice.');
   await pool.query('UPDATE uml_logs SET execution_model=$2, execution_provider=$3 WHERE id=$1',[logId,model,settings.executionProvider]);
   for(const fileId of fileIds){
    signal.throwIfAborted();const pages=selectedPages.get(fileId);
    if(pages){const upload=await uploadSelectedPages(fileId,pages,settings.executionProvider as ContextProvider);temporary.push({provider:settings.executionProvider as ContextProvider,fileId:upload.fileId});effectiveRefs.set(fileId,{fileId:upload.fileId,uri:upload.uri});}
    else effectiveRefs.set(fileId,await providerFile(fileId,settings.executionProvider as ContextProvider));
   }
   return await withTrackedUsage({provider:settings.executionProvider,model,operation:'responses',logId,search:!!tools && choice!=='none',fileMapUsage},async record=>{
   signal.throwIfAborted();
   trace('provider_request_started');
   if(settings.executionProvider==='anthropic'||settings.executionProvider==='gemini') {
    const result=await nativeGenerate({provider:settings.executionProvider,model,system:typeof body.instructions==='string'?body.instructions:undefined,input:typeof body.input==='string'?body.input:parts.filter(part=>part.type==='input_text').map(part=>part.text).join('\n'),fileParts:typeof body.input==='string'?undefined:parts.map(part=>part.type==='input_text'?{text:part.text}:{fileId:effectiveRefs.get(part.file_id)!.fileId,uri:effectiveRefs.get(part.file_id)!.uri}),schema:format && format!=='json'?format:undefined,json:format==='json',webSearch:!!tools && choice!=='none',timeout:300000,signal,onUsage:record,...(streaming?{onText}:{})});
    trace('provider_response_received');return {kind:'native' as const,result};
   }
   const openai=settings.executionProvider==='openai';
   const target=openai?'https://api.openai.com/v1/responses':ollamaChatUrl();
   const effectiveTranslated=parts.map(part=>part.type==='input_file'?{type:'input_file',file_id:effectiveRefs.get(part.file_id)!.fileId}:part);
   const effectiveInput=typeof body.input==='string'?body.input:[{role:'user',content:effectiveTranslated}];
   const upstream=openai?{model,input:effectiveInput,...(body.instructions?{instructions:body.instructions}:{}),...(body.text?{text:body.text}:{}),...(tools?{tools}:{}),...(choice?{tool_choice:choice}:{}),store:false,...(streaming?{stream:true}:{})}:{model,stream:streaming,...(format?{format}:{}),messages:[...(body.instructions?[{role:'system',content:body.instructions}]:[]),{role:'user',content:body.input}]};
   const r=await fetch(target,{method:'POST',headers:{'Content-Type':'application/json',...(openai?{Authorization:'Bearer '+process.env.OPENAI_API_KEY}:{})},body:JSON.stringify(upstream),redirect:'error',signal});
   trace('provider_headers_received',{http_status:r.status});
   if(!r.ok)throw new ProviderFailure(providerFailure('Execution',r.status,r.headers.get('x-request-id')));
   const result=streaming?await (openai?readOpenAIStream(r,onText,onRefusal,signal):readOllamaStream(r,onText,signal)):await r.json();await record(result);trace('provider_response_received');return {kind:openai?'openai' as const:'ollama' as const,result};
   });
   } finally {await Promise.all(temporary.map(file=>deleteContextFromProvider(file.provider,file.fileId).catch(()=>console.error('Could not delete temporary selected pages',{provider:file.provider}))));}
  })().then(value=>({ok:true as const,value}),error=>({ok:false as const,error}));
  try {
   const checked=await guardTask;stage='guard_decision';
   if(!checked.ok){const error=checked.error;const reason=error instanceof ProviderFailure?error.message:error instanceof NativeProviderError?providerFailure('Guard',error.status):!available(settings.guardProvider)?'Guard provider is not configured':error instanceof Error&&error.name==='TimeoutError'?'Guard provider timed out':'Guard provider unavailable or returned an invalid verdict';await updateLog(logId,'guard_error',reason);await finishLog(logId,'failed',reason);return fail('Screening unavailable; request blocked',503,headers)}
   const verdict=checked.verdict;
   if(verdict.verdict==='violation'){
    const message=await applyViolation(id,logId,verdict.reason,endpoint.revoke_on_violation);
    return fail(message,endpoint.revoke_on_violation?403:503,headers);
   }
   stage='record_guard_verdict';await updateLog(logId,verdict.verdict,verdict.reason);trace('guard_verdict_recorded',{verdict:verdict.verdict});
   stage='file_access_check';const access=await accessTask;
   if(!access.ok){await finishLog(logId,'failed','File access check failed');return fail('File access check unavailable; request blocked',503,headers)}
   if(!access.allowed){await finishLog(logId,'failed','File access denied');return fail('File access denied',403,headers)}
   stage='authorization_recheck';
   const currentEndpoint=await authorize(id,req,true);
   if(currentEndpoint?.paused){await finishLog(logId,'failed','Endpoint paused before response');return fail('Endpoint is paused',503,headers)}
   if(!currentEndpoint){await finishLog(logId,'failed','Key revoked before response');return fail('Key revoked',403,headers)}
   if(currentEndpoint.terms_version!==endpoint.terms_version||currentEndpoint.execution_provider!==endpoint.execution_provider||currentEndpoint.execution_model!==endpoint.execution_model||currentEndpoint.structured_outputs!==endpoint.structured_outputs||currentEndpoint.web_search!==endpoint.web_search||currentEndpoint.file_access!==endpoint.file_access){await finishLog(logId,'failed','Endpoint settings changed during screening');return fail('Endpoint settings changed; retry the request',409,headers)}
   if(streaming){
    const transport=new TransformStream<Uint8Array,Uint8Array>();const writer=transport.writable.getWriter(),encoder=new TextEncoder();
    void writer.closed.catch(()=>controller.abort());
    const abortWriter=()=>{void writer.abort(signal.reason).catch(()=>{});};signal.addEventListener('abort',abortWriter,{once:true});
    const responseId='resp_'+randomUUID().replaceAll('-',''),messageId='msg_'+randomUUID().replaceAll('-',''),created=Math.floor(Date.now()/1000);
    let sequence=0,outputText='',refusalText='',partType:'text'|'refusal'|null=null;
    const base={id:responseId,object:'response',created_at:created,model:'private',error:null,incomplete_details:null,instructions:body.instructions||null,parallel_tool_calls:false,tools:tools||[],tool_choice:choice||'auto'};
    const send=async(type:string,fields:Record<string,unknown>)=>{await writer.write(encoder.encode(`event: ${type}\ndata: ${JSON.stringify({type,sequence_number:sequence++,...fields})}\n\n`));};
    const startPart=async(type:'text'|'refusal')=>{if(partType&&partType!==type)throw Error('Unsupported mixed provider output');if(!partType){partType=type;await send('response.content_part.added',{item_id:messageId,output_index:0,content_index:0,part:type==='text'?{type:'output_text',text:'',annotations:[],logprobs:[]}:{type:'refusal',refusal:''}});}};
    sendDelta=async delta=>{await startPart('text');outputText+=delta;await send('response.output_text.delta',{item_id:messageId,output_index:0,content_index:0,delta,logprobs:[]});};
    sendRefusal=async delta=>{await startPart('refusal');refusalText+=delta;await send('response.refusal.delta',{item_id:messageId,output_index:0,content_index:0,delta});};
    streamHandedOff=true;
    void (async()=>{
     try {
      await send('response.created',{response:{...base,status:'in_progress',output:[],usage:null}});
      await send('response.in_progress',{response:{...base,status:'in_progress',output:[],usage:null}});
      await send('response.output_item.added',{output_index:0,item:{id:messageId,type:'message',status:'in_progress',role:'assistant',content:[]}});
      releaseGate(true);
      const execution=await executionTask;if(!execution.ok)throw execution.error;
      const {kind,result}=execution.value;
      const annotations=kind==='native'?result.annotations:kind==='openai'?(result.output??[]).flatMap((item:any)=>(item.content??[]).flatMap((part:any)=>part.annotations??[])):[];
      const usage=kind==='native'?result.usage:kind==='openai'?result.usage??null:{input_tokens:result.prompt_eval_count??0,output_tokens:result.eval_count??0,total_tokens:(result.prompt_eval_count??0)+(result.eval_count??0)};
      const refusal=kind==='openai'?(result.output??[]).flatMap((item:any)=>(item.content??[]).filter((part:any)=>part.type==='refusal').map((part:any)=>part.refusal)).join(''):'';
      if(refusal&&!outputText&&!refusalText)await sendRefusal(refusal);
      if(!partType)await startPart('text');
      if(refusalText)await send('response.refusal.done',{item_id:messageId,output_index:0,content_index:0,refusal:refusalText});
      const part=refusalText?{type:'refusal',refusal:refusalText}:{type:'output_text',text:outputText,annotations,logprobs:[]};
      for(const [index,annotation] of annotations.entries())await send('response.output_text.annotation.added',{item_id:messageId,output_index:0,content_index:0,annotation_index:index,annotation});
      if(!refusalText)await send('response.output_text.done',{item_id:messageId,output_index:0,content_index:0,text:outputText,logprobs:[]});
      await send('response.content_part.done',{item_id:messageId,output_index:0,content_index:0,part});
      const complete=kind!=='openai'||result.status==='completed';
      const message={id:messageId,type:'message',status:complete?'completed':'incomplete',role:'assistant',content:[part]};
      await send('response.output_item.done',{output_index:0,item:message});
      const searches=kind==='openai'&&tools?(result.output??[]).filter((item:any)=>item.type==='web_search_call').map((item:any)=>({id:item.id,type:'web_search_call',status:item.status,...(item.action?{action:item.action}:{})})):kind==='native'&&result.searchUsed?[{id:'ws_'+randomUUID().replaceAll('-',''),type:'web_search_call',status:'completed'}]:[];
      for(const [index,item] of searches.entries()){await send('response.output_item.added',{output_index:index+1,item});await send('response.output_item.done',{output_index:index+1,item});}
      await finishLog(logId,complete?'succeeded':'failed',complete?null:'Execution provider did not complete the response');
      const incompleteReason=['max_output_tokens','content_filter'].includes(result.incomplete_details?.reason)?result.incomplete_details.reason:'max_output_tokens';
      await send(complete?'response.completed':'response.incomplete',{response:{...base,status:complete?'completed':'incomplete',incomplete_details:complete?null:{reason:incompleteReason},output:[message,...searches],usage}});
     } catch(error) {
      releaseGate(false);controller.abort();
      const timedOut=error instanceof Error&&error.name==='TimeoutError';
      const reason=timedOut?'Execution provider timed out':error instanceof FileModelConflict?error.message:'The streaming request was interrupted or the provider failed';
      try{await finishLog(logId,'failed',reason);}catch{console.error('Could not record streaming failure',{logId});}
      try{await send('error',{code:timedOut?'provider_timeout':'provider_error',message:reason,param:null});}catch{/* Client disconnected. */}
     } finally {signal.removeEventListener('abort',abortWriter);controller.abort();releaseGate(false);await writer.close().catch(()=>{});}
    })();
    return new Response(transport.readable,{headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
   }
   stage='provider_request';const execution=await executionTask;
   if(!execution.ok){if(execution.error instanceof FileModelConflict){await finishLog(logId,'failed',execution.error.message);return fail(execution.error.message,409,headers)}throw execution.error;}
   stage='finalize';const finalEndpoint=await authorize(id,req,true);
   if(finalEndpoint?.paused){await finishLog(logId,'failed','Endpoint paused before response');return fail('Endpoint is paused',503,headers)}
   if(!finalEndpoint){await finishLog(logId,'failed','Key revoked before response');return fail('Key revoked',403,headers)}
   const {kind,result}=execution.value;
   if(kind==='native'){
    await finishLog(logId,'succeeded');
    return Response.json({id:'resp_'+randomUUID().replaceAll('-',''),object:'response',created_at:Math.floor(Date.now()/1000),status:'completed',error:null,incomplete_details:null,instructions:body.instructions||null,model:'private',output:[...(result.searchUsed?[{id:'ws_'+randomUUID().replaceAll('-',''),type:'web_search_call',status:'completed'}]:[]),{id:'msg_'+randomUUID().replaceAll('-',''),type:'message',status:'completed',role:'assistant',content:[{type:'output_text',text:result.text,annotations:result.annotations}]}],parallel_tool_calls:false,tools:tools||[],tool_choice:choice||'auto',usage:result.usage},{headers});
   }
   const now=Math.floor(Date.now()/1000);
   if(kind==='openai') {
   if(!Array.isArray(result.output))throw Error('Invalid response');
   const output=result.output.flatMap((item:{id:string,type:string,status:string,role:string,action?:unknown,content?:Array<{type:string,text?:string,refusal?:string,annotations?:unknown[]}>})=>{
    if(item.type==='web_search_call' && tools) return [{id:item.id,type:'web_search_call',status:item.status,...(item.action?{action:item.action}:{})}];
    if(item.type!=='message')return [];
    return [{id:item.id,type:'message',status:item.status,role:item.role,
     content:(item.content||[]).filter(part=>part.type==='output_text'||part.type==='refusal').map(part=>part.type==='refusal'?{type:'refusal',refusal:part.refusal}:{type:'output_text',text:part.text,annotations:part.annotations||[]})}];
   });
   await finishLog(logId,result.status==='completed'?'succeeded':'failed',result.status==='completed'?null:'Execution provider did not complete the response');
   return Response.json({id:result.id,object:'response',created_at:result.created_at,status:result.status,error:result.error?{code:'provider_error',message:'Execution provider reported an error'}:null,incomplete_details:result.incomplete_details?.reason && ['max_output_tokens','content_filter'].includes(result.incomplete_details.reason)?{reason:result.incomplete_details.reason}:null,instructions:body.instructions||null,model:'private',output,parallel_tool_calls:false,tools:tools||[],tool_choice:choice||'auto',usage:result.usage??null},{headers});
  }
  if(typeof result.message?.content!=='string')throw Error('Invalid response');
  await finishLog(logId,'succeeded');
  return Response.json({id:'resp_'+randomUUID().replaceAll('-',''),object:'response',created_at:now,status:'completed',error:null,incomplete_details:null,instructions:body.instructions||null,model:'private',output:[{id:'msg_'+randomUUID().replaceAll('-',''),type:'message',status:'completed',role:'assistant',content:[{type:'output_text',text:result.message.content,annotations:[]}]}],parallel_tool_calls:false,tools:[],tool_choice:'auto',usage:{input_tokens:result.prompt_eval_count||0,output_tokens:result.eval_count||0,total_tokens:(result.prompt_eval_count||0)+(result.eval_count||0)}},{headers});
 }catch(error){if(stage!=='provider_request'&&stage!=='finalize')throw error;const reason=error instanceof ProviderFailure?error.message:error instanceof NativeProviderError?providerFailure('Execution',error.status,error.requestId)+(error.providerStatus?' ['+error.providerStatus+']':''):error instanceof Error&&error.name==='TimeoutError'?'Execution provider timed out':'Unable to reach the execution provider or process its response';const diagnostic=error instanceof NativeProviderError?publicProviderDiagnostic(error.providerMessage):null;console.error('Text execution failed',{logId,stage,provider:settings.executionProvider,model:settings.executionModel,reason,diagnosticCode:diagnostic?.code});await finishLog(logId,'failed',reason);return Response.json({error:{message:diagnostic?diagnostic.message:reason,type:'api_error',code:diagnostic?.code??(error instanceof Error&&error.name==='TimeoutError'?'provider_timeout':'provider_error'),request_id:logId}},{status:error instanceof Error&&error.name==='TimeoutError'?504:502,headers})} finally {if(!streamHandedOff){releaseGate(false);controller.abort();}}

 } catch(error) {
  const errorName=error instanceof Error && /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(error.name)?error.name:'Error';
  console.error('Responses unexpected failure',JSON.stringify({logId,stage,elapsed_ms:Date.now()-startedAt,errorName}));
  try {await finishLog(logId,'failed','Unexpected error during '+stage);} catch {console.error('Responses activity update failed',JSON.stringify({logId,stage,elapsed_ms:Date.now()-startedAt}));}
  return Response.json({error:{message:'The endpoint could not complete the request.',type:'api_error',request_id:logId}},{status:500,headers});
 } finally {
  clearInterval(heartbeat);req.signal.removeEventListener('abort',aborted);trace('handler_finished');
 }

}
