import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {protocol} from './load-stream.mjs';
const source=ts.transpileModule(readFileSync(new URL('../lib/context-talk-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
const nativeSource=ts.transpileModule(readFileSync(new URL('../lib/native-providers.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const native={};new Function('exports','require',nativeSource)(native,()=>protocol);
test('classifies model and page selection failures without exposing private messages',()=>{
 const provider=Object.assign(new Error('private prompt and secret'),{name:'NativeProviderError',status:429,providerStatus:'RESOURCE_EXHAUSTED',requestId:'safe-id'});
 const result=api.describeTalkFailure(provider,'select_pages');assert.equal(result.code,'provider_error');assert.equal(result.httpStatus,429);assert.equal(result.requestId,'safe-id');assert.doesNotMatch(result.message,/private|secret/);
 assert.equal(api.describeTalkFailure(new SyntaxError('private response'),'select_pages').code,'invalid_selection_json');
 assert.equal(api.describeTalkFailure(new Error('Invalid page selection'),'select_pages').code,'invalid_page_selection');
});
test('recognizes a real provider error and explains HTTP 402',()=>{
 const error=new native.NativeProviderError(402,'RESOURCE_EXHAUSTED');
 const result=api.describeTalkFailure(error,'select_pages');assert.equal(result.code,'provider_billing');assert.equal(result.httpStatus,402);assert.match(result.message,/billing|credits/i);
});
test('classifies PDF upload, invalid maps and database save failures',()=>{
 const upload=api.describeTalkFailure(new Error('Gemini upload failed (HTTP 403)'),'prepare_selected_pdf');assert.match(upload.message,/HTTP 403/);
 assert.equal(api.describeTalkFailure(Object.assign(new Error('secret'),{name:'MapGenerationError'}),'select_pages').code,'invalid_map');
 const save=api.describeTalkFailure(new Error('secret'),'save_conversation');assert.equal(save.code,'save_failed');assert.equal(save.status,500);assert.doesNotMatch(save.message,/secret/);
});
