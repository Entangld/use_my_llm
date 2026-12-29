import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/file-model.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
const fallback={provider:'openai',model:'default'};
const assignment={file_id:'one',provider:'gemini',model:'cheap',threshold_percent:60};
test('uses endpoint model without an applicable file assignment',()=>{
 assert.deepEqual(api.resolveFileModel([],new Map(),fallback,['one']),fallback);
 assert.deepEqual(api.resolveFileModel([assignment],new Map([['one',59]]),fallback,['one']),fallback);
});
test('uses file model at the threshold and for unmapped files',()=>{
 assert.equal(api.resolveFileModel([assignment],new Map([['one',60]]),fallback,['one']).model,'cheap');
 assert.equal(api.resolveFileModel([assignment],new Map(),fallback,['one']).model,'cheap');
});
test('a disabled threshold applies the override regardless of selected page percentage',()=>{
 const disabled={...assignment,threshold_percent:null};
 assert.equal(api.resolveFileModel([disabled],new Map([['one',1]]),fallback,['one']).model,'cheap');
 assert.equal(api.resolveFileModel([disabled],new Map(),fallback,['one']).model,'cheap');
});
test('first applicable override follows request order, not database order',()=>{
 const other={file_id:'two',provider:'openai',model:'another',threshold_percent:50};
 assert.equal(api.resolveFileModel([other,assignment],new Map([['one',60],['two',50]]),fallback,['one','two']).model,'cheap');
 assert.equal(api.resolveFileModel([assignment,other],new Map([['one',60],['two',50]]),fallback,['two','one']).model,'another');
 assert.equal(api.resolveFileModel([assignment,other],new Map([['one',59],['two',50]]),fallback,['one','two']).model,'another');
});
