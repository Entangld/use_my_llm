import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../app/api/models/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let lastQuery;
const pool={query:async(sql,args)=>{lastQuery={sql,args};if(sql.startsWith('SELECT 1'))return {rowCount:0,rows:[]};return {rowCount:1,rows:[{model:'test'}]}}};
const mocks={'../../../lib/auth':{isAdmin:async()=>true},'../../../lib/db':{pool},'../../../lib/providers':{available:()=>true},'../test-model/route':{POST:async()=>Response.json({passed:true})},'../../../lib/image-generation':{generateImage:async()=>({})},'../../../lib/cost-tracking':{withTrackedUsage:async(_context,run)=>run(async()=>{})}};
const api={};new Function('exports','require',source)(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
const request=body=>({headers:new Headers(),url:'https://example.com',json:async()=>body});
const base={provider:'openai',model:'test',inputPrice:1,outputPrice:2};
test('stores optional reasoning and search pricing with distinct billing units',async()=>{
 const response=await api.PATCH(request({...base,reasoningSupported:true,reasoningPricing:'output',reasoningPrice:null,webSearchSupported:true,webSearchPrice:10,webSearchUnit:'queries'}));
 assert.equal(response.status,200);assert.deepEqual(lastQuery.args.slice(4,11),[true,'output',null,true,10,'queries',true]);
});
test('rejects inconsistent or invalid optional prices',async()=>{
 for(const change of [{reasoningSupported:false,reasoningPrice:1},{reasoningSupported:true,reasoningPricing:'output',reasoningPrice:1},{webSearchSupported:true,webSearchPrice:3},{webSearchSupported:true,webSearchPrice:-1,webSearchUnit:'calls'},{webSearchSupported:false,webSearchPrice:0,webSearchUnit:'calls'}])assert.equal((await api.PATCH(request({...base,...change}))).status,400);
});
test('legacy price edits preserve optional metadata',async()=>{
 assert.equal((await api.PATCH(request(base))).status,200);assert.equal(lastQuery.args[10],false);assert.deepEqual(lastQuery.args.slice(16,21),[false,false,false,false,false]);
});

test('validates optional cached prices and preserves unspecified cache rates',async()=>{
 assert.equal((await api.PATCH(request({...base,cacheReadPrice:0.25,cacheWrite30mPrice:1.25}))).status,200);
 assert.deepEqual(lastQuery.args.slice(11,16),[0.25,null,null,1.25,null]);
 assert.deepEqual(lastQuery.args.slice(16,21),[true,false,false,true,false]);
 for(const value of [-1,Infinity,'1'])assert.equal((await api.PATCH(request({...base,cacheReadPrice:value}))).status,400);
});

test('long context settings are validated and preserved when omitted',async()=>{
 assert.equal((await api.PATCH(request(base))).status,200);assert.equal(lastQuery.args[22],false);
 assert.equal((await api.PATCH(request({...base,longContextPricing:{mode:'tier',threshold:200000,inputPrice:4}}))).status,200);
 assert.deepEqual(lastQuery.args.slice(21),[{mode:'tier',threshold:200000,inputPrice:4},true]);
 assert.equal((await api.PATCH(request({...base,longContextPricing:{mode:'tier',threshold:0,inputPrice:4}}))).status,400);
});
