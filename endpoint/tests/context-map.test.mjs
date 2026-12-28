import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {PDFDocument} from 'pdf-lib';
const require=createRequire(import.meta.url);
const source=ts.transpileModule(readFileSync(new URL('../lib/context-map.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let nativeOutput='',stored=[],deleted=[],nativeOptions;
const errorSource=ts.transpileModule(readFileSync(new URL('../lib/context-map-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const mapErrors={};new Function('exports',errorSource)(mapErrors);
const mocks={'./context-map-errors':mapErrors,'./db':{pool:{query:async(sql,args)=>{stored.push({sql,args});return {rows:[]}}}},'./context-providers':{uploadContextToProvider:async()=>({fileId:'temp',uri:'provider-uri'}),deleteContextFromProvider:async(...args)=>deleted.push(args)},'./native-providers':{nativeGenerate:async(opts)=>{nativeOptions=opts;return {text:nativeOutput}},NativeProviderError:class extends Error{},NativeCompletionError:class extends Error{}},'./cost-tracking':{withTrackedUsage:async(_ctx,fn)=>fn(async()=>{})}};
const api={};new Function('exports','require',source)(api,name=>name in mocks?mocks[name]:require(name));
test('one complete PDF request returns a validated map for all pages',async()=>{
 nativeOutput=JSON.stringify({pages:[{page:2,summary:'Page two',topics:['B']},{page:1,summary:'Page one',topics:['A']}]});stored=[];deleted=[];
 const pages=await api.mapDocument('gemini','model',{fileId:'full',uri:'provider-uri'},2);
 assert.deepEqual(pages.map(p=>p.page),[1,2]);assert.equal(deleted.length,0);assert.equal(nativeOptions.maxOutputTokens,65536);
});
test('rejects empty, duplicate, or invalid page entries',async()=>{
 for(const pages of [[],[{page:1,summary:'x',topics:[]},{page:1,summary:'x',topics:[]}],[{page:1,summary:'x',topics:[]},{page:3,summary:'x',topics:[]}], [{page:1,summary:'x',topics:[]},{page:2,summary:3,topics:[]}]]) {
  nativeOutput=JSON.stringify({pages});await assert.rejects(api.mapDocument('gemini','model',{fileId:'full',uri:'provider-uri'},2));
 }
});
test('page selection validates page numbers and removes duplicates',async()=>{
 nativeOutput=JSON.stringify({pages:[2,1,2]});const pages=[{page:1,info:{}},{page:2,info:{}}];
 assert.deepEqual(await api.selectMapPages('gemini','model','question',pages,'log',new AbortController().signal),[1,2]);
 nativeOutput=JSON.stringify({pages:[3]});await assert.rejects(api.selectMapPages('gemini','model','question',pages,'log',new AbortController().signal),/Invalid page selection/);
});

test('accepts consecutive partial turns and identifies skipped or duplicate pages',async()=>{
 nativeOutput=JSON.stringify({pages:[{page:1,summary:'x',topics:[]}]});assert.equal((await api.mapDocument('gemini','model',{fileId:'full',uri:null},3)).length,1);
 nativeOutput=JSON.stringify({pages:[{page:1,summary:'x',topics:[]},{page:3,summary:'x',topics:[]}]});await assert.rejects(api.mapDocument('gemini','model',{fileId:'full',uri:null},3),/skipped page 2/);
 nativeOutput=JSON.stringify({pages:[{page:2,summary:'x',topics:[]}]});assert.equal((await api.mapDocument('gemini','model',{fileId:'full',uri:null},3,2))[0].page,2);assert.match(nativeOptions.input,/starting at page 2/);assert.equal(nativeOptions.fileParts[0].fileId,'full');assert.equal(nativeOptions.fileParts[1].text,nativeOptions.input);
 nativeOutput=JSON.stringify({pages:[{page:1,summary:'x',topics:[]},{page:1,summary:'x',topics:[]}]});await assert.rejects(api.mapDocument('gemini','model',{fileId:'full',uri:null},2),/page 1 more than once/);
 nativeOutput='invalid';await assert.rejects(api.mapDocument('gemini','model',{fileId:'full',uri:null},2),/not valid JSON/);
});
test('OpenAI turns put the same file in a stable message before changing instructions',async()=>{
 const old=globalThis.fetch,requests=[];
 try {globalThis.fetch=async(_url,options)=>{const body=JSON.parse(options.body);requests.push(body);const page=requests.length;return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({pages:[{page,summary:'x',topics:[]}]})}]}]});};
  await api.mapDocument('openai','model',{fileId:'full',uri:null},2,1);await api.mapDocument('openai','model',{fileId:'full',uri:null},2,2);
  assert.deepEqual(requests[0].input[0],requests[1].input[0]);assert.deepEqual(requests[0].input[0].content,[{type:'input_file',file_id:'full'}]);assert.notDeepEqual(requests[0].input[1],requests[1].input[1]);
 } finally {globalThis.fetch=old;}
});
test('domain and topic ranges are validated',async()=>{
 const domains=[{name:'Intro',start_page:1,end_page:2,topics:[{name:'Scope',start_page:1,end_page:1}]},{name:'Results',start_page:3,end_page:5,topics:[{name:'Sales',start_page:4,end_page:5}]}];
 nativeOutput=JSON.stringify({domains});assert.deepEqual(await api.mapDomains('gemini','model',{fileId:'full',uri:null},5),domains);assert.equal(nativeOptions.maxOutputTokens,65536);
 for(const bad of [[{name:'x',start_page:2,end_page:3,topics:[]}],[{name:'x',start_page:1,end_page:3,topics:[{name:'a',start_page:1,end_page:4}]}],[{name:'x',start_page:1,end_page:2,topics:['no range']}],[{name:'x',start_page:1,end_page:2,topics:[]}],[{name:'x',start_page:1,end_page:2,topics:[{name:'bad',start_page:2,end_page:1}]}]])assert.throws(()=>api.validateDomains(bad,5));
});
test('topic selection expands only selected topic ranges and deduplicates overlaps',async()=>{
 const domains=[{name:'Intro',start_page:1,end_page:2,topics:[{name:'Scope',start_page:1,end_page:2}]},{name:'Results',start_page:3,end_page:6,topics:[{name:'Revenue',start_page:3,end_page:4},{name:'Profit',start_page:4,end_page:5},{name:'Notes',start_page:6,end_page:6}]}];
 nativeOutput=JSON.stringify({pages:[2,3]});let selectedTopics;assert.deepEqual(await api.selectDomainPages('gemini','model','sales',domains,6,undefined,new AbortController().signal,undefined,topics=>{selectedTopics=topics}),[3,4,5]);assert.deepEqual(selectedTopics.map(t=>[t.domain,t.name,t.start_page,t.end_page,t.rangeSource]),[['Results','Revenue',3,4,'topic'],['Results','Profit',4,5,'topic']]);
 nativeOutput=JSON.stringify({pages:[6]});await assert.rejects(api.selectDomainPages('gemini','model','sales',domains,6,undefined,new AbortController().signal),/Invalid page selection/);
 await assert.rejects(api.selectDomainPages('gemini','model','sales',domains.slice(0,1),6,undefined,new AbortController().signal),/incomplete/);
});
test('legacy topic names use the full domain range',async()=>{
 const domains=[{name:'Intro',start_page:1,end_page:2,topics:['Scope']},{name:'Results',start_page:3,end_page:6,topics:['Revenue','Profit']}];
 nativeOutput=JSON.stringify({pages:[2]});let selectedTopics;assert.deepEqual(await api.selectDomainPages('gemini','model','sales',domains,6,undefined,new AbortController().signal,undefined,topics=>{selectedTopics=topics}),[3,4,5,6]);assert.equal(selectedTopics[0].rangeSource,'domain');
});
