import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {PDFDocument} from 'pdf-lib';
import ts from 'typescript';
const require=createRequire(import.meta.url),source=ts.transpileModule(readFileSync(new URL('../app/api/context/[id]/map/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let callback,bytes,results=[],writes=[],mapError=null,oneAtATime=false,turns=[],deleted=[],refs=[],previous=null;
const db={query:async(sql,args=[])=>{
 if(sql.includes('SELECT data FROM uml_context_chunks'))return {rows:[{data:bytes}]};
 if(sql==='SELECT page FROM uml_context_map_pages WHERE file_id=$1')return {rows:results.map(r=>({page:r.page})),rowCount:results.length};
 if(sql.startsWith('SELECT name,start_page,end_page,topics FROM uml_context_map_domains'))return {rows:results.sort((a,b)=>a.start_page-b.start_page),rowCount:results.length};
 writes.push({sql,args});return {rows:[],rowCount:1};
},connect:async()=>({query:async(sql,args=[])=>{writes.push({sql,args});if(sql.startsWith('INSERT INTO uml_context_map_domains'))results.push({start_page:args[1],end_page:args[2],name:args[3],topics:JSON.parse(args[4])});if(sql.includes('SELECT page_count FROM'))return {rows:[{page_count:2}],rowCount:1};if(sql.includes('SELECT 1 FROM uml_models'))return {rows:[{}],rowCount:1};if(sql.includes('SELECT * FROM uml_context_maps'))return {rows:previous?[previous]:[],rowCount:previous?1:0};return {rows:[],rowCount:1}},release:()=>{}})};
const mocks={'next/server':{after:fn=>{callback=fn}},'../../../../../lib/auth':{isAdmin:async()=>true},'../../../../../lib/db':{pool:db},'../../../../../lib/providers':{available:()=>true},'../../../../../lib/context-map':{mapDomains:async(_p,_m,_ref,_total,first)=>{if(mapError)throw mapError;turns.push(first);refs.push(_ref.fileId);return oneAtATime?[{start_page:first,end_page:first,name:`Domain ${first}`,topics:[]}]:[{start_page:1,end_page:2,name:'Domain',topics:[]}]},validateDomains:()=>{},uploadSelectedPages:async()=>({fileId:'subset',uri:null}),countMapTokens:async()=>123},'../../../../../lib/context-access':{providerFile:async()=>({fileId:'full',uri:null})},'../../../../../lib/context-providers':{deleteContextFromProvider:async(...args)=>deleted.push(args)},'../../../../../lib/context-map-errors':{mapFailureMessage:(_error,stage)=>`Specific ${stage} failure`}};
const api={};new Function('exports','require',source)(api,name=>name in mocks?mocks[name]:require(name));
test('mapping runs after response and saves the complete map and token count',async()=>{
 const pdf=await PDFDocument.create();pdf.addPage();pdf.addPage();bytes=Buffer.from(await pdf.save());results=[];writes=[];callback=null;
 const request=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'openai',model:'model'})});
 const response=await api.POST(request,{params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})});assert.equal(response.status,202);assert.equal(results.length,0);await callback();
 assert.equal(results[0].start_page,1);assert.equal(results[results.length-1].end_page,2);assert.ok(writes.some(w=>w.sql.includes("status='ready'")&&w.args[1]===123));
});

test('background model failures save the specific diagnostic',async()=>{
 results=[];writes=[];mapError=new Error('private provider detail');const original=console.error;console.error=()=>{};
 try {const request=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'openai',model:'model'})});await api.POST(request,{params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})});await callback();assert.ok(writes.some(w=>w.sql.includes("status='failed'")&&w.args[1]==='Specific model failure'));}
 finally {mapError=null;console.error=original;}
});

test('multiple turns save progress while reusing the same provider PDF',async()=>{
 results=[];writes=[];turns=[];deleted=[];refs=[];oneAtATime=true;
 try {const request=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'openai',model:'model'})});await api.POST(request,{params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})});await callback();assert.deepEqual(turns,[1,2]);assert.deepEqual(results.map(r=>r.start_page),[1,2]);assert.deepEqual(refs,['full','full']);assert.deepEqual(deleted,[]);assert.ok(writes.some(w=>w.sql.includes("status='ready'")));}
 finally {oneAtATime=false;}
});

test('resumes a partial domain map from its next uncovered page',async()=>{
 results=[{name:'First',start_page:1,end_page:1,topics:[]}];writes=[];turns=[];oneAtATime=true;previous={provider:'openai',model:'model',status:'failed',page_count:2,map_type:'domain_v2'};
 try {const request=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'openai',model:'model'})});await api.POST(request,{params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})});assert.ok(!writes.some(w=>w.sql.startsWith('DELETE FROM uml_context_map_domains')));await callback();assert.deepEqual(turns,[2]);assert.deepEqual(results.map(r=>r.start_page),[1,2]);}
 finally {previous=null;oneAtATime=false;}
});
test('replacing an old page map clears old entries instead of resuming it as domains',async()=>{
 results=[];writes=[];previous={provider:'openai',model:'model',status:'failed',page_count:2,map_type:'page'};
 try {const request=new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'openai',model:'model'})});await api.POST(request,{params:Promise.resolve({id:'12f4eb24-a094-4da1-9ba5-c46d036af0ad'})});assert.ok(writes.some(w=>w.sql.startsWith('DELETE FROM uml_context_map_pages')));assert.ok(writes.some(w=>w.sql.startsWith('DELETE FROM uml_context_map_domains')));}
 finally {previous=null;}
});
