import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../app/api/context/[id]/count-background/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id='12f4eb24-a094-4da1-9ba5-c46d036af0ad';
let callback,calls,completed;
const mocks={
 'next/server':{after:fn=>{callback=fn;}},
 '../../../../../lib/auth':{isAdmin:async()=>true},
 '../../../../../lib/db':{pool:{query:async(sql,args)=>{calls.push({sql,args});if(sql.startsWith('SELECT 1'))return {rowCount:1};if(sql.startsWith('SELECT provider'))return {rows:[{provider:'openai',model:'a'},{provider:'openai',model:'z'},{provider:'anthropic',model:'b'}]};if(sql.startsWith('INSERT'))return {rowCount:1};return {rowCount:1}}}},
 '../../../../../lib/providers':{available:()=>true},
 '../count/route':{POST:async(req)=>{completed.push(await req.json());return Response.json({ok:true});}},
};
const api={};new Function('exports','require',source)(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
test('starts counts after responding and records pending work before scheduling',async()=>{
 callback=null;calls=[];completed=[];
 const response=await api.POST(new Request('https://example.com/api',{method:'POST'}),{params:Promise.resolve({id})});
 assert.equal(response.status,202);assert.equal((await response.json()).scheduled,2);assert.equal(completed.length,0);assert.equal(calls.filter(c=>c.sql.startsWith('INSERT')).length,2);
 await callback();assert.deepEqual(completed,[{provider:'openai',model:'a'},{provider:'anthropic',model:'b'}]);assert.ok(calls.some(c=>c.sql.startsWith('UPDATE')));
});
