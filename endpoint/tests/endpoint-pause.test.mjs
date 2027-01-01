import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function load(path,mocks){const source=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const result={};new Function('exports','require',source)(result,name=>{if(name in mocks)return mocks[name];throw Error(name)});return result;}
let row={paused:false,revoked:false};
const admin=load('../app/api/endpoints/[id]/route.ts',{'../../../../lib/auth':{isAdmin:async()=>true},'../../../../lib/db':{pool:{query:async(sql,args)=>{if(sql.startsWith('UPDATE uml_endpoints SET revoke_on_violation')){if(row.revoked)return {rowCount:0,rows:[]};row.revoke_on_violation=args[1];return {rowCount:1,rows:[{revoke_on_violation:row.revoke_on_violation}]}}if(sql.startsWith('UPDATE uml_endpoints SET paused')){if(row.revoked)return {rowCount:0,rows:[]};row.paused=args[1];return {rowCount:1,rows:[{paused:row.paused}]}}throw Error(sql)}}},'../../../../lib/models':{},'../../../../lib/terms-review':{}});
const params={params:Promise.resolve({id:'id'})};
const request=body=>({headers:new Headers(),json:async()=>body});
test('admin can pause and resume, but cannot resume a revoked key',async()=>{row={paused:false,revoked:false};assert.equal((await admin.PATCH(request({paused:true}),params)).status,200);assert.equal(row.paused,true);assert.equal((await admin.PATCH(request({paused:false}),params)).status,200);assert.equal(row.paused,false);row.revoked=true;assert.equal((await admin.PATCH(request({paused:false}),params)).status,404);assert.equal((await admin.PATCH(request({paused:'yes'}),params)).status,400)});
let queries=[];
const screening=load('../lib/screening.ts',{'./db':{pool:{connect:async()=>({query:async(sql,args)=>{queries.push({sql,args});return {rows:[],rowCount:1}},release:()=>{}})}},'./native-providers':{},'./providers':{},'./cost-tracking':{},'node:crypto':{randomUUID:()=>''}});
test('violations atomically record the correct endpoint action',async()=>{for(const revoke of [false,true]){queries=[];const message=await screening.applyViolation('endpoint','log','reason',revoke);assert.match(message,revoke?/key revoked/:/endpoint paused/);assert.equal(queries[0].sql,'BEGIN');assert.match(queries[1].args[4],revoke?/key revoked/:/endpoint paused/);assert.match(queries[2].sql,revoke?/revoked=true/:/paused=true/);assert.equal(queries[3].sql,'COMMIT')}});

test('the violation action can be changed for an existing endpoint',async()=>{row={paused:false,revoked:false};assert.equal((await admin.PATCH(request({revokeOnViolation:false}),params)).status,200);assert.equal(row.revoke_on_violation,false);assert.equal((await admin.PATCH(request({revokeOnViolation:true}),params)).status,200);assert.equal(row.revoke_on_violation,true);assert.equal((await admin.PATCH(request({revokeOnViolation:'true'}),params)).status,400)});

const imageApi=load('../app/e/[id]/v1/images/generations/route.ts',{
 '../../../../../../lib/common':{authorize:async()=>({paused:true}),cors:()=>({'Access-Control-Allow-Origin':'https://example.com'}),originAllowed:()=>true},
 '../../../../../../lib/db':{},'../../../../../../lib/settings':{},'../../../../../../lib/providers':{},'../../../../../../lib/screening':{},'../../../../../../lib/image-generation':{},'../../../../../../lib/cost-tracking':{}
});
test('a paused image endpoint returns 503 with CORS headers before processing',async()=>{const response=await imageApi.POST(new Request('https://gateway.example',{method:'POST'}),params);assert.equal(response.status,503);assert.equal(response.headers.get('access-control-allow-origin'),'https://example.com');assert.match((await response.json()).error.message,/paused/i)});
