import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {PDFDocument} from 'pdf-lib';
const require=createRequire(import.meta.url);
const source=ts.transpileModule(readFileSync(new URL('../lib/context-map.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let nativeOutput='',stored=[],deleted=[],nativeOptions,pdfBytes=null,uploadedBytes=null;
const errorSource=ts.transpileModule(readFileSync(new URL('../lib/context-map-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const mapErrors={};new Function('exports',errorSource)(mapErrors);
const mocks={'./context-map-errors':mapErrors,'./db':{pool:{query:async(sql,args)=>{stored.push({sql,args});return {rows:pdfBytes?[{data:pdfBytes}]:[]}}}},'./context-providers':{uploadContextToProvider:async(_provider,_name,bytes)=>{uploadedBytes=bytes;return {fileId:'temp',uri:'provider-uri'}},deleteContextFromProvider:async(...args)=>deleted.push(args)},'./native-providers':{nativeGenerate:async(opts)=>{nativeOptions=opts;return {text:nativeOutput}},NativeProviderError:class extends Error{},NativeCompletionError:class extends Error{}},'./cost-tracking':{withTrackedUsage:async(_ctx,fn)=>fn(async()=>{})}};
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

test('domain review validates subtopics and off-topic page ranges',async()=>{
 const topics=[{topic_id:1,domain:'Overview',name:'Business',start_page:1,end_page:3},{topic_id:2,domain:'Overview',name:'Operations',start_page:4,end_page:6}];
 const review={topic_id:1,subtopics:[{start_page:1,end_page:2,description:'Business strategy'}],off_topic:[{start_page:2,end_page:3,description:'Unrelated revenue detail'}]};
 nativeOutput=JSON.stringify({reviews:[review]});assert.deepEqual(await api.reviewMapTopics('gemini','model',{fileId:'full',uri:null},6,topics),[review]);assert.match(nativeOptions.input,/Do not look for or follow page references/);assert.equal(nativeOptions.fileParts[0].fileId,'full');
 for(const invalid of [[],[{...review,topic_id:2}],[{...review,off_topic:[{start_page:3,end_page:4,description:'Outside topic'}]}],[{...review,subtopics:[{start_page:0,end_page:2,description:'Bad page'}]}],[{...review,subtopics:[{start_page:3,end_page:2,description:'Invalid range'}]}]]){nativeOutput=JSON.stringify({reviews:invalid});await assert.rejects(api.reviewMapTopics('gemini','model',{fileId:'full',uri:null},6,topics));}
});
test('domain excerpts contain only selected pages and preserve original page offsets in the review prompt',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage([100,100]);pdf.addPage([200,200]);pdf.addPage([300,300]);pdfBytes=Buffer.from(await pdf.save());
 try {
  const ref=await api.uploadSelectedPages('file',[2,3],'gemini');const subset=await PDFDocument.load(uploadedBytes);
  assert.equal(subset.getPageCount(),2);assert.equal(subset.getPage(0).getWidth(),200);assert.equal(subset.getPage(1).getWidth(),300);
  nativeOutput=JSON.stringify({reviews:[{topic_id:1,subtopics:[{description:'Detail',start_page:2,end_page:3}],off_topic:[]}]});
  await api.reviewMapTopics('gemini','model',ref,3,[{topic_id:1,domain:'Results',name:'Sales',start_page:2,end_page:3}],1000,{start_page:2,end_page:3});
  assert.match(nativeOptions.input,/physical page 1 is original page 2/);assert.match(nativeOptions.input,/add 1 to each physical page number/);assert.equal(nativeOptions.fileParts[0].fileId,'temp');
 } finally {pdfBytes=null;uploadedBytes=null;}
});
test('page selection can find off-topic information and includes explicit references',async()=>{
 const domains=[{name:'Overview',start_page:1,end_page:3,topics:[{name:'Business',start_page:1,end_page:3,reviewed:true,off_topic:[{page:2,description:'Revenue summary'}],references:[{source_page:2,target_page:5,description:'See revenue table'}]}]},{name:'Results',start_page:4,end_page:6,topics:[{name:'Financials',start_page:4,end_page:6}]}];
 nativeOutput=JSON.stringify({pages:[2]});let chosen;assert.deepEqual(await api.selectDomainPages('gemini','model','revenue',domains,6,undefined,new AbortController().signal,undefined,topics=>{chosen=topics}),[2,5]);assert.equal(chosen[0].name,'Revenue summary');assert.deepEqual(chosen[0].additionalPages,[5]);assert.match(nativeOptions.input,/Revenue summary/);
 nativeOutput=JSON.stringify({pages:[1]});assert.deepEqual(await api.selectDomainPages('gemini','model','business',domains,6,undefined,new AbortController().signal),[1,2,3,5]);
});

test('page selection expands new finding and reference ranges',async()=>{
 const domains=[{name:'Overview',start_page:1,end_page:3,topics:[{name:'Business',start_page:1,end_page:3,reviewed:true,off_topic:[{start_page:2,end_page:3,description:'Revenue summary'}],references:[{start_page:5,end_page:6,description:'Financial statements'}]}]},{name:'Results',start_page:4,end_page:6,topics:[{name:'Financials',start_page:4,end_page:6}]}];
 nativeOutput=JSON.stringify({pages:[2]});let chosen;assert.deepEqual(await api.selectDomainPages('gemini','model','revenue',domains,6,undefined,new AbortController().signal,undefined,topics=>{chosen=topics}),[2,3,5,6]);assert.deepEqual(chosen[0].additionalPages,[5,6]);assert.equal(chosen[0].name,'Revenue summary');
});

test('page selection ignores legacy references that overlap the topic range',async()=>{
 const domains=[{name:'Intro',start_page:1,end_page:5,topics:[{name:'Business',start_page:3,end_page:5,references:[{start_page:4,end_page:6,description:'Overlapping'},{target_page:2,source_page:4,description:'Earlier detail'}]}]},{name:'Later',start_page:6,end_page:8,topics:[{name:'Other',start_page:6,end_page:8}]}];
 nativeOutput=JSON.stringify({pages:[1]});assert.deepEqual(await api.selectDomainPages('gemini','model','business',domains,8,undefined,new AbortController().signal),[2,3,4,5]);assert.doesNotMatch(nativeOptions.input,/Overlapping/);
});

test('page selection can choose a specific reviewed subtopic instead of a whole topic',async()=>{
 const domains=[{name:'Overview',start_page:1,end_page:6,topics:[{name:'Business',start_page:1,end_page:6,reviewed:true,review_version:2,subtopics:[{start_page:3,end_page:4,description:'Business strategy'}],off_topic:[{start_page:5,end_page:5,description:'Unrelated dividend policy'}]}]}];
 nativeOutput=JSON.stringify({pages:[2]});let chosen;assert.deepEqual(await api.selectDomainPages('gemini','model','strategy',domains,6,undefined,new AbortController().signal,undefined,topics=>{chosen=topics}),[3,4]);assert.equal(chosen[0].name,'Business strategy');assert.match(nativeOptions.input,/Business strategy/);
 nativeOutput=JSON.stringify({pages:[3]});assert.deepEqual(await api.selectDomainPages('gemini','model','dividend',domains,6,undefined,new AbortController().signal),[5]);
});

test('domain reviews keep the same document prefix for cache reuse',async()=>{
 const ref={fileId:'full',uri:'provider-uri'},a=[{topic_id:1,domain:'First',name:'A',start_page:1,end_page:1}],b=[{topic_id:2,domain:'Second',name:'B',start_page:2,end_page:2}];
 for(const provider of ['anthropic','gemini']){nativeOutput=JSON.stringify({reviews:[{topic_id:1,subtopics:[],off_topic:[]}]});await api.reviewMapTopics(provider,'model',ref,2,a);const first=structuredClone(nativeOptions.fileParts);nativeOutput=JSON.stringify({reviews:[{topic_id:2,subtopics:[],off_topic:[]}]});await api.reviewMapTopics(provider,'model',ref,2,b);assert.deepEqual(first[0],nativeOptions.fileParts[0]);assert.equal(first[0].fileId,'full');assert.equal(first[0].cache,provider==='anthropic');assert.notEqual(first[1].text,nativeOptions.fileParts[1].text);}
 const old=globalThis.fetch,requests=[];try{globalThis.fetch=async(_url,options)=>{const body=JSON.parse(options.body);requests.push(body);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reviews:[{topic_id:requests.length,subtopics:[],off_topic:[]}]})}]}]})};await api.reviewMapTopics('openai','model',ref,2,a);await api.reviewMapTopics('openai','model',ref,2,b);assert.deepEqual(requests[0].input[0],requests[1].input[0]);assert.notDeepEqual(requests[0].input[1],requests[1].input[1]);}finally{globalThis.fetch=old;}
});
