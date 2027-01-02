import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {providerStream,protocol} from './load-stream.mjs';
const require=createRequire(import.meta.url),source=ts.transpileModule(readFileSync(new URL('../app/api/context/[id]/talk/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const errorSource=ts.transpileModule(readFileSync(new URL('../lib/context-talk-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const diagnostics={};new Function('exports',errorSource)(diagnostics);
let selected=[1],tracked=[],trackedContexts=[],deleted=[],nativeParts,selectionModel,allowed=true,mapPresent=true,partial=false,mapType='page',messages=[],waitForAnswer=null,selectionFailure=null;
const db={query:async (sql,args)=>{
 if(sql.startsWith('SELECT f.id'))return {rowCount:1,rows:[{filename:'report.pdf',page_count:2}]};
 if(sql.startsWith('SELECT 1 FROM uml_context_files'))return {rowCount:1,rows:[{}]};
 if(sql.startsWith('SELECT id::text AS id,data'))return {rows:messages};
 if(sql.startsWith('INSERT INTO uml_context_chat_messages')){const row={id:String(messages.length+1),data:JSON.parse(args[1]),created_at:'2026-12-29T10:00:00.000Z'};messages.push(row);return {rowCount:1,rows:[{id:row.id,created_at:row.created_at}]};}
 if(sql.startsWith('DELETE FROM uml_context_chat_messages')){messages=[];return {rowCount:1};}
 if(sql.startsWith('SELECT provider,model,page_count'))return {rowCount:mapPresent?1:0,rows:mapPresent?[{provider:'openai',model:'mapper',page_count:2,map_type:mapType}]:[]};
 if(sql.startsWith('SELECT name,start_page'))return {rowCount:2,rows:[{name:'One',start_page:1,end_page:1,topics:[]},{name:'Two',start_page:2,end_page:2,topics:[]}]};
 if(sql.startsWith('SELECT page,info'))return {rowCount:2,rows:[{page:1,info:{}},{page:2,info:{}}]};
 throw Error(sql);
}};
const mocks={
 '../../../../../lib/provider-stream':providerStream,
 '../../../../../lib/context-talk-errors':diagnostics,
 '../../../../../lib/auth':{isAdmin:async()=>allowed},'../../../../../lib/db':{pool:db},'../../../../../lib/providers':{available:provider=>provider!=='openai'},
 '../../../../../lib/context-access':{providerFile:async()=>({fileId:'full',uri:'full-uri'})},
 '../../../../../lib/context-map':{selectMapPages:async(_p,_m,_q,_pages,_id,_signal,onEstimate)=>{selectionModel=[_p,_m];if(selectionFailure)throw selectionFailure;onEstimate({estimatedCost:0.01,complete:true,notes:[]});return selected},selectDomainPages:async(_p,_m,_q,_domains,_count,_id,_signal,onEstimate,onSelection)=>{selectionModel=[_p,_m];if(selectionFailure)throw selectionFailure;onEstimate({estimatedCost:0.01,complete:true,notes:[]});onSelection(selected.length?[{domain:'One',name:'Revenue',start_page:1,end_page:1,rangeSource:'topic'}]:[]);return selected},uploadSelectedPages:async()=>({fileId:'partial',uri:'partial-uri'})},
 '../../../../../lib/context-providers':{deleteContextFromProvider:async(...args)=>deleted.push(args)},
 '../../../../../lib/native-providers':{nativeGenerate:async(opts)=>{nativeParts=opts.fileParts;if(waitForAnswer)await waitForAnswer();if(opts.onText){await opts.onText('A ');await opts.onText('response');}await opts.onUsage({});return {text:'A response'}}},
 '../../../../../lib/cost-tracking':{withTrackedUsage:async(ctx,fn)=>{tracked.push(ctx.operation);trackedContexts.push(ctx);return fn(async()=>ctx.onEstimate?.({estimatedCost:0.02,complete:!partial,notes:partial?['Pricing unknown']:[]}))}},
};
const api={};new Function('exports','require',source)(api,name=>name in mocks?mocks[name]:require(name));
const params={params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})};
const request=body=>new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'gemini',model:'answer',question:'What is this?',mode:'whole',...body})});
test('whole-file answer uses full file and records its cost',async()=>{tracked=[];const r=await api.POST(request({}),params),data=await r.json();assert.equal(r.status,200);assert.equal(nativeParts[1].fileId,'full');assert.deepEqual(tracked,['context_talk']);assert.equal(data.cost.amount,0.02);assert.equal(data.cost.complete,true);});
test('streams answer fragments followed by final cost and map details',async()=>{
 selected=[1];const response=await api.POST(request({mode:'map',stream:true}),params);assert.match(response.headers.get('content-type'),/text\/event-stream/);const events=[];await protocol.readEventStream(response,'sse',(data,event)=>events.push({event,data}));
 assert.deepEqual(events.filter(event=>event.event==='status').map(event=>event.data.message),['Checking the file and model…','Finding relevant pages using the file map…','Preparing 1 of 2 pages for the model…','Waiting for the model to respond…','Calculating the request cost…','Saving the conversation…']);
 assert.deepEqual(events.filter(event=>event.event==='delta').map(event=>event.data.text),['A ','response']);const completed=events.find(event=>event.event==='completed').data;assert.equal(completed.answer,'A response');assert.deepEqual(completed.pages,[1]);assert.ok(Math.abs(completed.cost.amount-0.03)<1e-10);
});
test('whole-file streaming reports preparation and model status',async()=>{
 const response=await api.POST(request({stream:true}),params),events=[];await protocol.readEventStream(response,'sse',(data,event)=>events.push({event,data}));
 assert.deepEqual(events.filter(event=>event.event==='status').map(event=>event.data.message),['Checking the file and model…','Preparing the full PDF for the model…','Waiting for the model to respond…','Calculating the request cost…','Saving the conversation…']);
});
test('reports the failure stage and safe provider diagnostic in the streamed error',async()=>{
 selectionFailure=Object.assign(new Error('private prompt'),{name:'NativeProviderError',status:429,providerStatus:'RESOURCE_EXHAUSTED'});const logs=[],original=console.error;
 try {console.error=(...args)=>logs.push(JSON.stringify(args));const response=await api.POST(request({mode:'map',stream:true}),params),events=[];await protocol.readEventStream(response,'sse',(data,event)=>events.push({event,data}));const failed=events.find(item=>item.event==='error');assert.equal(failed.data.stage,'select_pages');assert.match(failed.data.error,/429/);assert.match(logs.join(''),/select_pages/);assert.doesNotMatch(logs.join(''),/private prompt/);}
 finally {console.error=original;selectionFailure=null;}
});
test('restores and clears the saved conversation for the file',async()=>{
 messages=[];const result=await (await api.POST(request({includeHistory:true}),params)).json();assert.equal(result.includeHistory,true);
 const list=await (await api.GET(new Request('https://example.com'),params)).json();assert.equal(list.messages.length,1);assert.equal(list.messages[0].question,'What is this?');assert.equal(list.messages[0].id,result.id);assert.equal(result.createdAt,'2026-12-29T10:00:00.000Z');assert.equal(list.messages[0].createdAt,result.createdAt);assert.equal(list.messages[0].pageCount,2);assert.equal(list.messages[0].includeHistory,true);
 assert.equal((await api.DELETE(new Request('https://example.com',{method:'DELETE'}),params)).status,200);assert.deepEqual((await (await api.GET(new Request('https://example.com'),params)).json()).messages,[]);
 allowed=false;try{assert.equal((await api.GET(new Request('https://example.com'),params)).status,401);assert.equal((await api.DELETE(new Request('https://example.com',{method:'DELETE'}),params)).status,401);}finally{allowed=true;}
});
test('an answer in progress can be saved after another session clears the chat',async()=>{
 messages=[];let start,finish;const started=new Promise(resolve=>{start=resolve}),waiting=new Promise(resolve=>{finish=resolve});waitForAnswer=async()=>{start();await waiting;};
 try {const answer=api.POST(request({}),params);await started;assert.equal((await api.DELETE(new Request('https://example.com',{method:'DELETE'}),params)).status,200);finish();const response=await answer;assert.equal(response.status,200);assert.equal(messages.length,1);}
 finally {waitForAnswer=null;}
});
test('map answer uses the selected model for page selection and records both costs',async()=>{tracked=[];trackedContexts=[];deleted=[];selected=[1];const r=await api.POST(request({mode:'map'}),params),data=await r.json();assert.equal(r.status,200);assert.deepEqual(selectionModel,['gemini','answer']);assert.equal(nativeParts[1].fileId,'partial');assert.ok(Math.abs(data.cost.amount-0.03)<1e-10);assert.equal(data.cost.complete,true);assert.deepEqual(data.pages,[1]);assert.deepEqual(deleted,[['gemini','partial']]);assert.deepEqual(trackedContexts[0].fileMapUsage,[{fileId:'12f4eb24-a094-4da1-9ba5-c46d036af0ad',filename:'report.pdf',selectedPages:1,totalPages:2,usedWhole:false}]);});
test('map fallback and incomplete prices are shown explicitly',async()=>{selected=[];partial=true;trackedContexts=[];try{const r=await api.POST(request({mode:'map'}),params),data=await r.json();assert.equal(data.usedWhole,true);assert.equal(data.cost.complete,false);assert.equal(nativeParts[1].fileId,'full');assert.equal(trackedContexts[0].fileMapUsage[0].selectedPages,2);assert.equal(trackedContexts[0].fileMapUsage[0].usedWhole,true);}finally{partial=false;selected=[1];}});
test('rejects missing map and unauthorized users',async()=>{mapPresent=false;try{assert.equal((await api.POST(request({mode:'map'}),params)).status,400);}finally{mapPresent=true}allowed=false;try{assert.equal((await api.POST(request({}),params)).status,401);}finally{allowed=true}});

test('domain maps use the selected model and include selection cost',async()=>{mapType='domain';try{const r=await api.POST(request({mode:'map'}),params),data=await r.json();assert.equal(r.status,200);assert.deepEqual(selectionModel,['gemini','answer']);assert.deepEqual(data.pages,[1]);assert.ok(Math.abs(data.cost.amount-0.03)<1e-10);}finally{mapType='page';}});
test('topic-range maps use mapped selection',async()=>{mapType='domain_v2';try{const r=await api.POST(request({mode:'map'}),params),data=await r.json();assert.equal(r.status,200);assert.deepEqual(data.pages,[1]);assert.deepEqual(data.selectedTopics,[{domain:'One',name:'Revenue',start_page:1,end_page:1,rangeSource:'topic'}]);}finally{mapType='page';}});
