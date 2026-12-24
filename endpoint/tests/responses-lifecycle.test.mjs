import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const source=ts.transpileModule(readFileSync(new URL('../app/e/[id]/v1/responses/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const endpoint={id:'endpoint',domain:'example.com',terms:'allow cats',terms_version:1,execution_provider:'openai',execution_model:'model',structured_outputs:false,web_search:false,file_access:'none'};
let authCalls=0, failAuth=false, statuses=[];
let guard=async()=>({verdict:'allowed',reason:'ok'}), revoked=false;
let checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));
const mock={
 '../../../../../lib/cost-tracking':{withTrackedUsage:async(_context,run)=>run(async()=>{})},
 '../../../../../lib/context-access':{parseFileInput:input=>typeof input==='string'?[{type:'input_text',text:input}]:input?.[0]?.content ?? null,readyFiles:async ids=>ids.map(id=>({id,size_bytes:100})),providerFile:async()=>({fileId:'provider-file',uri:null}),accessibleFiles:(id,access,ids)=>checkFiles(id,access,ids)},
 '../../../../../lib/common':{authorize:async()=>{authCalls++;if(failAuth&&authCalls===2)throw Error('database credentials should not appear');return endpoint},cors:()=>({}),originAllowed:()=>true},
 '../../../../../lib/db':{pool:{query:async()=>({rows:[],rowCount:1}),connect:async()=>({query:async sql=>{if(sql.startsWith('UPDATE uml_endpoints SET revoked'))revoked=true;return {rows:[],rowCount:1}},release:()=>{}})}},
 '../../../../../lib/settings':{getSettings:async()=>({guardProvider:'openai',guardModel:'guard'})},
 '../../../../../lib/screening':{createLog:async()=>'log-123',updateLog:async()=>{},finishLog:async(_id,status,reason)=>statuses.push({status,reason}),screen:()=>guard(),providerFailure:()=>'',ProviderFailure:class extends Error{}},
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
test('file authorization runs with guard and execution and denies unselected files',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';const guardPending=deferred(),accessPending=deferred(),started=deferred(),accessStarted=deferred();guard=()=>guardPending.promise;checkFiles=()=>{accessStarted.resolve();return accessPending.promise};const oldFetch=globalThis.fetch,restore=silence();let signal;
 try {globalThis.fetch=(_url,options)=>{signal=options.signal;started.resolve();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}));};let finished=false;const response=api.POST(fileRequest(),params).then(r=>{finished=true;return r});await Promise.all([started.promise,accessStarted.promise]);guardPending.resolve({verdict:'allowed',reason:'ok'});await new Promise(resolve=>setImmediate(resolve));assert.equal(finished,false);accessPending.resolve([]);assert.equal((await response).status,403);assert.equal(signal.aborted,true);assert.equal(statuses[0].reason,'File access denied');}finally{endpoint.file_access='none';guard=async()=>({verdict:'allowed',reason:'ok'});checkFiles=async(_id,_access,ids)=>ids.map(id=>({id}));globalThis.fetch=oldFetch;restore();}
});
test('file access check failures cancel execution and fail closed',async()=>{
 authCalls=0;failAuth=false;statuses=[];endpoint.file_access='selected';const accessPending=deferred(),started=deferred();checkFiles=()=>accessPending.promise;const oldFetch=globalThis.fetch,restore=silence();let signal;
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
