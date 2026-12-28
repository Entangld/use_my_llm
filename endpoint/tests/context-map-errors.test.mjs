import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const js=ts.transpileModule(readFileSync(new URL('../lib/context-map-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',js)(api);
test('reports provider limits and status without exposing provider text',()=>{
 const limit=api.mapProviderFailure(400,'maximum context length exceeded; private document');assert.equal(limit.code,'input_too_large');assert.doesNotMatch(limit.message,/private document/);
 assert.match(api.mapProviderFailure(429).message,/rate limit or quota/);
 assert.match(api.mapProviderFailure(401).message,/authentication/);
 assert.match(api.mapProviderFailure(400,'unsafe provider details').message,/HTTP 400/);
});
test('distinguishes timeouts, preparation and storage errors',()=>{
 assert.match(api.mapFailureMessage(new DOMException('','TimeoutError'),'model'),/timed out/);
 assert.match(api.mapFailureMessage(Error('secret'),'save'),/database/);
 assert.doesNotMatch(api.mapFailureMessage(Error('secret'),'save'),/secret/);
});
