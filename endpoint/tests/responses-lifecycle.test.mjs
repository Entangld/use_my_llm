import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {providerStream,protocol} from './load-stream.mjs';
const require=createRequire(import.meta.url);
let OpenAI;try{OpenAI=createRequire(new URL('../../docs/package.json',import.meta.url))('openai').default;}catch{/* The docs SDK is optional when testing the endpoint alone. */}
const source=ts.transpileModule(readFileSync(new URL('../app/e/[id]/v1/responses/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const endpoint={id:'endpoint',domain:'example.com',paused:false,revoke_on_violation:true,terms:'allow cats',terms_version:1,execution_provider:'openai',execution_model:'model',structured_outputs:false,web_search:false,file_access:'none'};
let authCalls=0, failAuth=false, statuses=[];
let guard=async()=>({verdict:'allowed',reason:'ok'}), revoked=false;
let checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));
let fileAssignments=[];
let mapsRows=[], selection=async()=>[1], deleted=[],trackedContexts=[];
const fileModelSource=ts.transpileModule(readFileSync(new URL('../lib/file-model.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const fileModel={};new Function('exports',fileModelSource)(fileModel);
const mock={
 '../../../../../lib/provider-stream':providerStream,
 '../../../../../lib/file-model':fileModel,
 '../../../../../lib/context-map':{selectMapPages:(...args)=>selection(...args),selectDomainPages:(...args)=>selection(...args),uploadSelectedPages:async()=>({fileId:'selected-file',uri:null})},
 '../../../../../lib/context-providers':{deleteContextFromProvider:async(...args)=>deleted.push(args)},
 '../../../../../lib/cost-tracking':{withTrackedUsage:async(context,run)=>{trackedContexts.push(context);return run(async()=>{})}},
 '../../../../../lib/context-access':{parseFileInput:input=>typeof input==='string'?[{type:'input_text',text:input}]:input?.[0]?.content ?? null,readyFiles:async ids=>ids.map(id=>({id,size_bytes:100})),providerFile:async()=>({fileId:'provider-file',uri:null}),accessibleFiles:(id,access,ids)=>checkFiles(id,access,ids)},
 '../../../../../lib/common':{authorize:async()=>{authCalls++;if(failAuth&&authCalls===2)throw Error('database credentials should not appear');return endpoint},cors:()=>({}),originAllowed:()=>true},
 '../../../../../lib/db':{pool:{query:async sql=>sql.startsWith('SELECT file_id,provider,model,threshold_percent')?{rows:fileAssignments,rowCount:fileAssignments.length}:sql.startsWith('SELECT file_id,provider,model,page_count')?{rows:sql.includes('enabled=true')?mapsRows.filter(map=>map.enabled!==false):mapsRows,rowCount:mapsRows.length}:sql.startsWith('SELECT name,start_page,end_page,topics FROM uml_context_map_domains')?{rows:[{name:'Intro',start_page:1,end_page:1,topics:[]},{name:'Results',start_page:2,end_page:2,topics:[]}],rowCount:2}:sql.startsWith('SELECT page,info FROM uml_context_map_pages')?{rows:[{page:1,info:{summary:'one'}},{page:2,info:{summary:'two'}}],rowCount:2}:{rows:[],rowCount:1},connect:async()=>({query:async sql=>{if(sql.startsWith('UPDATE uml_endpoints SET revoked'))revoked=true;return {rows:[],rowCount:1}},release:()=>{}})}},
 '../../../../../lib/settings':{getSettings:async()=>({guardProvider:'openai',guardModel:'guard'})},
 '../../../../../lib/screening':{createLog:async()=>'log-123',updateLog:async()=>{},finishLog:async(_id,status,reason)=>statuses.push({status,reason}),applyViolation:async(_id,_logId,_reason,revoke)=>{if(revoke)revoked=true;else endpoint.paused=true;return revoke?'Usage terms violated; key revoked':'Usage terms violated; endpoint paused'},screen:()=>guard(),providerFailure:()=>'',ProviderFailure:class extends Error{}},
 '../../../../../lib/providers':{available:()=>true,ollamaChatUrl:()=>''},
 '../../../../../lib/native-providers':{NativeProviderError:class extends Error{},publicProviderDiagnostic:()=>null},
};
const api={};new Function('exports','require',source)(api,name=>name in mock?mock[name]:require(name));
function request(){return new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:'PRIVATE PROMPT'})})}
const params={params:Promise.resolve({id:'endpoint'})};
test('unexpected errors after screening finalize activity without logging private data',async()=>{
 authCalls=0;failAuth=true;statuses=[];const lines=[];const info=console.info,error=console.error;
 try {console.info=(...args)=>lines.push(JSON.stringify(args));console.error=(...args)=>lines.push(JSON.stringify(args));const response=await api.POST(request(),params);assert.equal(response.status,500);assert.deepEqual(statuses,[{status:'failed',reason:'Unexpected error during authorization_recheck'}]);assert.match(lines.join('\n'),/guard_verdict_recorded/);assert.match(lines.join('\n'),/authorization_recheck/);assert.doesNotMatch(lines.join('\n'),/PRIVATE PROMPT|database credentials/);}finally{console.info=info;console.error=error;}
});
test('successful execution records provider lifecycle and completed activity',async()=>{
 authCalls=0;failAuth=false;statuses=[];const lines=[];const info=console.info,oldFetch=globalThis.fetch;
 try {console.info=(...args)=>lines.push(JSON.stringify(args));globalThis.fetch=async()=>Response.json({id:'response',created_at:1,status:'completed',output:[]});const response=await api.POST(request(),params);assert.equal(response.status,200);assert.equal(statuses[0].status,'succeeded');assert.match(lines.join('\n'),/provider_request_started/);assert.match(lines.join('\n'),/provider_response_received/);assert.match(lines.join('\n'),/handler_finished/);assert.doesNotMatch(lines.join('\n'),/PRIVATE PROMPT/);}finally{console.info=info;globalThis.fetch=oldFetch;}
});

function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject};}
function silence(){const info=console.info,error=console.error;console.info=()=>{};console.error=()=>{};return ()=>{console.info=info;console.error=error};}
test('execution starts concurrently and its response waits for guard approval',async()=>{
 authCalls=0;failAuth=false;statuses=[];const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();
 try {globalThis.fetch=async()=>{started.resolve();return Response.json({id:'response',created_at:1,status:'completed',output:[]})};let finished=false;const response=api.POST(request(),params).then(r=>{finished=true;return r});await started.promise;await new Promise(resolve=>setImmediate(resolve));assert.equal(finished,false);pending.resolve({verdict:'allowed',reason:'ok'});assert.equal((await response).status,200);assert.equal(statuses[0].status,'succeeded');}finally{guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
test('guard violation aborts execution and revokes the key',async()=>{
 authCalls=0;failAuth=false;statuses=[];revoked=false;const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();let signal;
 try {globalThis.fetch=(_url,options)=>{signal=options.signal;started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));};const response=api.POST(request(),params);await started.promise;pending.resolve({verdict:'violation',reason:'not permitted'});assert.equal((await response).status,403);assert.equal(signal.aborted,true);assert.equal(revoked,true);}finally{guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
test('guard failure aborts execution and never returns the provider output',async()=>{
 authCalls=0;failAuth=false;statuses=[];const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();let signal;
 try {globalThis.fetch=(_url,options)=>{signal=options.signal;started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));};const response=api.POST(request(),params);await started.promise;pending.reject(Error('guard offline'));assert.equal((await response).status,503);assert.equal(signal.aborted,true);assert.equal(statuses[0].status,'failed');}finally{guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
test('a provider response completed before a violation is never returned',async()=>{
 authCalls=0;failAuth=false;statuses=[];revoked=false;const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();
 try {globalThis.fetch=async()=>{started.resolve();return Response.json({id:'private-provider-response',created_at:1,status:'completed',output:[]})};const response=api.POST(request(),params);await started.promise;await new Promise(resolve=>setImmediate(resolve));pending.resolve({verdict:'violation',reason:'not permitted'});const result=await response;assert.equal(result.status,403);assert.doesNotMatch(await result.text(),/private-provider-response/);assert.equal(revoked,true);}finally{guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});

function fileRequest(){return new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:[{role:'user',content:[{type:'input_text',text:'test'},{type:'input_file',file_id:'file-id'}]}]})})}
test('streams OpenAI-compatible events only after guard approval',async()=>{
 authCalls=0;statuses=[];const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();
 try {
  globalThis.fetch=async(_url,options)=>{assert.equal(JSON.parse(options.body).stream,true);started.resolve();const events=[{type:'response.output_text.delta',delta:'Hello'},{type:'response.completed',response:{id:'provider',status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Hello',annotations:[]}]}],usage:{input_tokens:2,output_tokens:1,total_tokens:3}}}];return new Response(events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join(''));};
  let returned=false;const request=new Request('https://example.com',{method:'POST',body:JSON.stringify({input:'hello',stream:true})});const promise=api.POST(request,params).then(response=>{returned=true;return response});await started.promise;await new Promise(resolve=>setImmediate(resolve));assert.equal(returned,false);pending.resolve({verdict:'allowed',reason:'ok'});const response=await promise;assert.match(response.headers.get('content-type'),/text\/event-stream/);const text=await response.text();assert.match(text,/response.output_text.delta/);assert.match(text,/Hello/);assert.match(text,/response.completed/);assert.equal(statuses.at(-1).status,'succeeded');
 } finally {guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
test('OpenAI SDK consumes and accumulates the gateway stream',{skip:!OpenAI},async()=>{
 authCalls=0;statuses=[];const oldFetch=globalThis.fetch,restore=silence();
 try {
  globalThis.fetch=async()=>new Response([{type:'response.output_text.delta',delta:'Hello'},{type:'response.completed',response:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Hello',annotations:[]}]}],usage:{input_tokens:2,output_tokens:1,total_tokens:3}}}].map(event=>`data: ${JSON.stringify(event)}\n\n`).join(''));
  const client=new OpenAI({apiKey:'test',baseURL:'https://gateway.example/e/endpoint/v1',fetch:async(input,init)=>api.POST(new Request(input,init),params)});
  const stream=client.responses.stream({model:'private',input:'hello'});const response=await stream.finalResponse();assert.equal(response.output[0].content[0].text,'Hello');assert.equal(response.usage.total_tokens,3);
 } finally {globalThis.fetch=oldFetch;restore();}
});
test('never releases streamed output when the guard rejects',async()=>{
 authCalls=0;statuses=[];revoked=false;const pending=deferred(),started=deferred();guard=()=>pending.promise;const oldFetch=globalThis.fetch,restore=silence();
 try {
  globalThis.fetch=async()=>{started.resolve();return new Response('data: {"type":"response.output_text.delta","delta":"PRIVATE PROVIDER OUTPUT"}\n\n');};
  const request=new Request('https://example.com',{method:'POST',body:JSON.stringify({input:'hello',stream:true})});const response=api.POST(request,params);await started.promise;pending.resolve({verdict:'violation',reason:'not permitted'});const result=await response;assert.equal(result.status,403);assert.doesNotMatch(await result.text(),/PRIVATE PROVIDER OUTPUT/);assert.equal(revoked,true);
 } finally {guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
test('delivers text before the provider completes the response',async()=>{
 authCalls=0;statuses=[];const oldFetch=globalThis.fetch,restore=silence(),encoder=new TextEncoder();let upstream;
 try {
  globalThis.fetch=async()=>new Response(new ReadableStream({start(controller){upstream=controller;controller.enqueue(encoder.encode('data: {"type":"response.output_text.delta","delta":"First"}\n\n'));}}));
  const response=await api.POST(new Request('https://example.com',{method:'POST',body:JSON.stringify({input:'hello',stream:true})}),params);const reader=response.body.getReader();let received='';while(!received.includes('response.output_text.delta')){const chunk=await reader.read();received+=new TextDecoder().decode(chunk.value);}
  assert.match(received,/First/);assert.doesNotMatch(received,/response.completed/);
  upstream.enqueue(encoder.encode('data: {"type":"response.completed","response":{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"First","annotations":[]}]}],"usage":{"input_tokens":2,"output_tokens":1,"total_tokens":3}}}\n\n'));upstream.close();
  while(true){const chunk=await reader.read();if(chunk.done)break;received+=new TextDecoder().decode(chunk.value);}assert.match(received,/response.completed/);assert.equal(statuses.at(-1).status,'succeeded');
 } finally {globalThis.fetch=oldFetch;restore();}
});
test('streams Ollama output as OpenAI-compatible events',async()=>{
 authCalls=0;statuses=[];endpoint.execution_provider='ollama';const oldFetch=globalThis.fetch,restore=silence();
 try {globalThis.fetch=async(_url,options)=>{assert.equal(JSON.parse(options.body).stream,true);return new Response('{"message":{"content":"Hello"},"done":false}\n{"message":{"content":"!"},"done":true,"prompt_eval_count":4,"eval_count":2}\n');};const response=await api.POST(new Request('https://example.com',{method:'POST',body:JSON.stringify({input:'hello',stream:true})}),params);const events=[];await protocol.readEventStream(response,'sse',(data,event)=>events.push({data,event}));assert.equal(events.filter(event=>event.event==='response.output_text.delta').map(event=>event.data.delta).join(''),'Hello!');assert.equal(events.find(event=>event.event==='response.completed').data.response.usage.total_tokens,6);
 } finally {endpoint.execution_provider='openai';globalThis.fetch=oldFetch;restore();}
});
test('marks a disconnected stream as failed and cancels upstream reading',async()=>{
 authCalls=0;statuses=[];const oldFetch=globalThis.fetch,restore=silence();let cancelled=false;
 try {
  globalThis.fetch=async()=>new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"first"}\n\n'));},cancel(){cancelled=true;}}));
  const response=await api.POST(new Request('https://example.com',{method:'POST',body:JSON.stringify({input:'hello',stream:true})}),params);const reader=response.body.getReader();let received='';while(!received.includes('response.output_text.delta')){const chunk=await reader.read();received+=new TextDecoder().decode(chunk.value);}await reader.cancel();
  for(let i=0;i<20&&!statuses.some(item=>item.status==='failed');i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(statuses.at(-1)?.status,'failed');assert.equal(cancelled,true);
 } finally {globalThis.fetch=oldFetch;restore();}
});
test('file authorization runs with guard and execution and denies unselected files',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';const guardPending=deferred(),accessPending=deferred(),started=deferred(),accessStarted=deferred();guard=()=>guardPending.promise;checkFiles=(()=>{let calls=0;return (_id,_access,ids)=>{if(++calls===1)return Promise.resolve(ids.map(id=>({id})));accessStarted.resolve();return accessPending.promise}})();const oldFetch=globalThis.fetch,restore=silence();let signal;
 try {globalThis.fetch=(_url,options)=>{signal=options.signal;started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));};let finished=false;const response=api.POST(fileRequest(),params).then(r=>{finished=true;return r});await Promise.all([started.promise,accessStarted.promise]);guardPending.resolve({verdict:'allowed',reason:'ok'});await new Promise(resolve=>setImmediate(resolve));assert.equal(finished,false);accessPending.resolve([]);assert.equal((await response).status,403);assert.equal(signal.aborted,true);assert.equal(statuses[0].reason,'File access denied');}finally{endpoint.file_access='none';guard=async()=>({verdict:'allowed',reason:'ok'});checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));globalThis.fetch=oldFetch;restore();}
});
test('file access check failures cancel execution and fail closed',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';const accessPending=deferred(),started=deferred();checkFiles=(()=>{let calls=0;return (_id,_access,ids)=>++calls===1?Promise.resolve(ids.map(id=>({id}))):accessPending.promise})();const oldFetch=globalThis.fetch,restore=silence();let signal;
 try {globalThis.fetch=(_url,options)=>{signal=options.signal;started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));};const response=api.POST(fileRequest(),params);await started.promise;accessPending.reject(Error('database unavailable'));assert.equal((await response).status,503);assert.equal(signal.aborted,true);}finally{endpoint.file_access='none';checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));globalThis.fetch=oldFetch;restore();}
});
test('provider timeout returns 504 and marks activity failed before the platform limit',async()=>{
 authCalls=0;failAuth=false;statuses=[];const oldFetch=globalThis.fetch,originalTimeout=AbortSignal.timeout,restore=silence();let timeoutMs;
 try {
  AbortSignal.timeout=ms=>{timeoutMs=ms;return originalTimeout(10)};
  globalThis.fetch=(_url,options)=>new Promise((_resolve,reject)=>{if(options.signal.aborted)reject(options.signal.reason);else options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});});
  const response=await api.POST(request(),params);const body=await response.json();
  assert.equal(response.status,504);assert.equal(body.error.code,'provider_timeout');assert.equal(statuses[0].status,'failed');assert.equal(statuses[0].reason,'Execution provider timed out');assert.ok(timeoutMs>0&&timeoutMs<=270000);
 } finally {AbortSignal.timeout=originalTimeout;globalThis.fetch=oldFetch;restore();}
});

test('mapped file selection runs alongside guard and sends only selected pages',async()=>{
 authCalls=0;failAuth=false;statuses=[];deleted=[];trackedContexts=[];endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'anthropic',model:'map-model',page_count:2}];const pending=deferred(),started=deferred();guard=()=>pending.promise;let selectionModel;selection=async(provider,model)=>{selectionModel=[provider,model];started.resolve();return [1]};const oldFetch=globalThis.fetch,restore=silence();let sent;
 try {globalThis.fetch=async(_url,opts)=>{sent=JSON.parse(opts.body);return Response.json({id:'response',created_at:1,status:'completed',output:[]})};const response=api.POST(fileRequest(),params);await started.promise;await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(selectionModel,['openai','model']);assert.equal(sent.input[0].content[1].file_id,'selected-file');pending.resolve({verdict:'allowed',reason:'ok'});assert.equal((await response).status,200);assert.deepEqual(deleted,[['openai','selected-file']]);assert.deepEqual(trackedContexts[0].fileMapUsage,[{fileId:'file-id',filename:'file-id',selectedPages:1,totalPages:2,usedWhole:false}]);}finally{endpoint.file_access='none';mapsRows=[];guard=async()=>({verdict:'allowed',reason:'ok'});selection=async()=>[1];globalThis.fetch=oldFetch;restore();}
});
test('mapped file selection never sees files denied by access checks',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'openai',model:'map-model',page_count:2}];let called=false;selection=async()=>{called=true;return [1]};checkFiles=async()=>[];const restore=silence();
 try {assert.equal((await api.POST(fileRequest(),params)).status,403);assert.equal(called,false);}finally{endpoint.file_access='none';mapsRows=[];checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));selection=async()=>[1];restore();}
});
test('a guard violation aborts in-flight mapped page selection',async()=>{
 authCalls=0;failAuth=false;statuses=[];revoked=false;endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'openai',model:'map-model',page_count:2}];const pending=deferred(),started=deferred();guard=()=>pending.promise;let aborted=false;
 selection=async(_provider,_model,_question,_pages,_log,signal)=>{started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(new DOMException('aborted','AbortError'));},{once:true}));};const restore=silence();
 try {const response=api.POST(fileRequest(),params);await started.promise;pending.resolve({verdict:'violation',reason:'not permitted'});assert.equal((await response).status,403);assert.equal(aborted,true);assert.equal(revoked,true);}finally{endpoint.file_access='none';mapsRows=[];guard=async()=>({verdict:'allowed',reason:'ok'});selection=async()=>[1];restore();}
});

test('domain-mapped inference passes domains to selection and uses the selected PDF',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'anthropic',model:'map-model',page_count:2,map_type:'domain'}];let selectedDomains,selectionModel;selection=async(provider,model,_question,domains)=>{selectionModel=[provider,model];selectedDomains=domains;return [2]};const oldFetch=globalThis.fetch,restore=silence();let sent;
 try {globalThis.fetch=async(_url,opts)=>{sent=JSON.parse(opts.body);return Response.json({id:'response',created_at:1,status:'completed',output:[]})};assert.equal((await api.POST(fileRequest(),params)).status,200);assert.deepEqual(selectionModel,['openai','model']);assert.equal(selectedDomains[1].name,'Results');assert.equal(sent.input[0].content[1].file_id,'selected-file');}finally{endpoint.file_access='none';mapsRows=[];selection=async()=>[1];globalThis.fetch=oldFetch;restore();}
});

test('a disabled file map bypasses page selection and sends the full file',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'openai',model:'map-model',page_count:2,map_type:'domain',enabled:false}];let called=false,sent;selection=async()=>{called=true;return [1]};const oldFetch=globalThis.fetch,restore=silence();
 try {globalThis.fetch=async(_url,opts)=>{sent=JSON.parse(opts.body);return Response.json({id:'response',created_at:1,status:'completed',output:[]})};assert.equal((await api.POST(fileRequest(),params)).status,200);assert.equal(called,false);assert.equal(sent.input[0].content[1].file_id,'provider-file');}finally{endpoint.file_access='none';mapsRows=[];selection=async()=>[1];globalThis.fetch=oldFetch;restore();}
});


test('file model applies only when selected page usage reaches its threshold',async()=>{
 authCalls=0;failAuth=false;statuses=[];trackedContexts=[];endpoint.file_access='selected';mapsRows=[{file_id:'file-id',provider:'openai',model:'map-model',page_count:4,map_type:'domain'}];fileAssignments=[{file_id:'file-id',provider:'openai',model:'cheap',threshold_percent:50}];let pages=[1];selection=async()=>pages;const oldFetch=globalThis.fetch,restore=silence();const sent=[];
 try {globalThis.fetch=async(_url,opts)=>{sent.push(JSON.parse(opts.body));return Response.json({id:'response',created_at:1,status:'completed',output:[]})};assert.equal((await api.POST(fileRequest(),params)).status,200);assert.equal(sent.at(-1).model,'model');pages=[1,2];assert.equal((await api.POST(fileRequest(),params)).status,200);assert.equal(sent.at(-1).model,'cheap');assert.equal(trackedContexts.at(-1).model,'cheap');}finally{endpoint.file_access='none';mapsRows=[];fileAssignments=[];selection=async()=>[1];globalThis.fetch=oldFetch;restore();}
});
test('first applicable file override wins in request order',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';fileAssignments=[{file_id:'other',provider:'openai',model:'second',threshold_percent:0},{file_id:'file-id',provider:'openai',model:'first',threshold_percent:0}];const oldFetch=globalThis.fetch,restore=silence();let sent;
 const req=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:[{role:'user',content:[{type:'input_text',text:'test'},{type:'input_file',file_id:'file-id'},{type:'input_file',file_id:'other'}]}]})});
 try {globalThis.fetch=async(_url,opts)=>{sent=JSON.parse(opts.body);return Response.json({id:'response',created_at:1,status:'completed',output:[]})};const response=await api.POST(req,params);assert.equal(response.status,200);assert.equal(sent.model,'first');assert.equal((await response.json()).model,'private');}finally{endpoint.file_access='none';fileAssignments=[];globalThis.fetch=oldFetch;restore();}
});

test('violation pauses a new endpoint and subsequent requests return 503',async()=>{
 authCalls=0;statuses=[];revoked=false;endpoint.paused=false;endpoint.revoke_on_violation=false;guard=async()=>({verdict:'violation',reason:'not permitted'});const oldFetch=globalThis.fetch,restore=silence();
 try {globalThis.fetch=async()=>Response.json({id:'private',output:[]});const result=await api.POST(request(),params);assert.equal(result.status,503);assert.equal(endpoint.paused,true);assert.equal(revoked,false);assert.equal((await api.GET(new Request('https://example.com'),params)).status,503);assert.equal((await api.POST(request(),params)).status,503);endpoint.paused=false;guard=async()=>({verdict:'allowed',reason:'ok'});assert.equal((await api.POST(request(),params)).status,200);} finally {endpoint.paused=false;endpoint.revoke_on_violation=true;guard=async()=>({verdict:'allowed',reason:'ok'});globalThis.fetch=oldFetch;restore();}
});
