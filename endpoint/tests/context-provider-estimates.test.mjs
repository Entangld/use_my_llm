import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compile=path=>ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const cost={};new Function('exports',compile('../lib/context-cost.ts'))(cost);
let maps=[];
const pool={query:async sql=>{
 if(sql.includes('FROM uml_context_files f'))return {rows:[{id:'f1',providers:[]}]};
 if(sql.includes('FROM uml_models m'))return {rows:[{provider:'openai',model:'a',inputPrice:1,longContextPricing:{mode:'none'}},{provider:'openai',model:'b',inputPrice:2,longContextPricing:{mode:'none'}}]};
 if(sql.includes('FROM uml_context_maps m'))return {rows:maps};
 if(sql.includes('FROM uml_context_provider_counts'))return {rows:[{file_id:'f1',provider:'openai',count_model:'a',input_tokens:1000,error:null,counted_at:new Date()}]};
 throw Error(sql);
}};
const mocks={'node:crypto':{randomUUID:()=>''},'../../../lib/auth':{isAdmin:async()=>true},'../../../lib/db':{pool},'../../../lib/context-files':{displayUniqueFilenames:files=>files},'../../../lib/context-cost':cost,'../../../lib/providers':{providerAvailability:()=>({openai:true})}};
const api={};new Function('exports','require',compile('../app/api/context/route.ts'))(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
test('provider count is shared while each model uses its own input price',async()=>{
 const response=await api.GET(new Request('https://example.com'));const result=await response.json();const [a,b]=result.files[0].model_estimates;
 assert.equal(a.inputTokens,1000);assert.equal(b.inputTokens,1000);assert.equal(b.countModel,'a');assert.equal(a.estimatedCost,0.001);assert.equal(b.estimatedCost,0.002);
});

test('detailed review progress counts only fully reviewed domains',async()=>{
 maps=[{file_id:'f1',map_type:'domain_v2',status:'computing',detailed:true,completed_pages:10,page_count:10,updated_at:new Date(),domains:[{name:'Overview',topics:[{reviewed:true,review_version:2},{reviewed:true,review_version:2}]},{name:'Financials',topics:[{reviewed:true,review_version:2},{reviewed:false}]},{name:'Appendix',topics:[{reviewed:true,review_version:1}]}]}];
 try {const response=await api.GET(new Request('https://example.com'));const map=(await response.json()).files[0].page_map;assert.equal(map.phase,'review');assert.equal(map.total_domains,3);assert.equal(map.reviewed_domains,1);assert.equal(map.current_domain,'Financials');} finally {maps=[];}
});
