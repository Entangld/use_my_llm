import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';

const require=createRequire(import.meta.url);
function load(path,mocks={}) {
 const source=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};new Function('exports','require',source)(exports,name=>name in mocks?mocks[name]:require(name));return exports;
}
const contextFiles=load('../lib/context-files.ts');
const all=[{id:'1',filename:'report.pdf',created_at:'2026-01-01',size_bytes:20},{id:'2',filename:'report.pdf',created_at:'2026-01-02',size_bytes:30},{id:'3',filename:'report (2).pdf',created_at:'2026-01-03',size_bytes:40}];
let allowed=[all[1]],authorized=true,paused=false,queries=0;
const api=load('../app/e/[id]/v1/files/route.ts',{
 '../../../../../lib/common':{authorize:async()=>authorized?{file_access:'selected',paused}:null,cors:()=>({}),originAllowed:()=>false},
 '../../../../../lib/context-access':{accessibleFiles:async()=>allowed},
 '../../../../../lib/context-files':contextFiles,
 '../../../../../lib/db':{pool:{query:async()=>{queries++;return {rows:all}}}},
});
const params={params:Promise.resolve({id:'endpoint'})};
test('file list uses global indexed labels without exposing inaccessible files',async()=>{
 const result=await (await api.GET(new Request('https://example.com'),params)).json();
 assert.deepEqual(result.data.map(file=>[file.id,file.filename]),[['2','report (3).pdf']]);
 assert.equal(queries,1);
});
test('empty and unauthorized listings do not fetch filenames',async()=>{
 queries=0;allowed=[];assert.deepEqual((await (await api.GET(new Request('https://example.com'),params)).json()).data,[]);assert.equal(queries,0);
 authorized=false;assert.equal((await api.GET(new Request('https://example.com'),params)).status,401);assert.equal(queries,0);
});

test('paused endpoints cannot list files',async()=>{authorized=true;paused=true;queries=0;try {assert.equal((await api.GET(new Request('https://example.com'),params)).status,503);assert.equal(queries,0);} finally {paused=false}});
