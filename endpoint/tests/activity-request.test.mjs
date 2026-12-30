import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/activity-request.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
test('extracts text, instructions and unique file IDs from Responses input',()=>{
 assert.deepEqual(api.requestDetails({instructions:'Be brief',input:[{role:'user',content:[{type:'input_text',text:'Summarize'},{type:'input_file',file_id:'file-1'},{type:'input_file',file_id:'file-1'}]}]}),{prompts:['Summarize'],instructions:'Be brief',files:['file-1']});
});
test('extracts image and simple text prompts and tolerates malformed input',()=>{
 assert.deepEqual(api.requestDetails({prompt:'A galaxy'}).prompts,['A galaxy']);
 assert.deepEqual(api.requestDetails({input:'Hello'}).prompts,['Hello']);
 assert.deepEqual(api.requestDetails({input:[null,{content:[null,{}]}]}),{prompts:[],instructions:null,files:[]});
});
