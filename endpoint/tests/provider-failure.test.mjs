import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';

const source=ts.transpileModule(readFileSync(new URL('../lib/screening.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};const realRequire=createRequire(import.meta.url);
new Function('exports','require',source)(api,name=>name.startsWith('.')?{}:realRequire(name));

test('preserves exact upstream status and safe request ID for execution failures',()=>{
 assert.equal(api.providerFailure('Execution',503,'req_abc123'),'Execution provider is unavailable (HTTP 503; request ID req_abc123)');
 assert.equal(api.providerFailure('Execution',504),'Execution provider is unavailable (HTTP 504)');
 assert.equal(api.providerFailure('Execution',429),'Execution provider rate limit or quota was reached (HTTP 429)');
 assert.equal(api.providerFailure('Guard',401),'Guard provider rejected authentication or access (HTTP 401)');
});

test('does not expose arbitrary response-header content',()=>{
 assert.equal(api.providerFailure('Execution',500,'invalid\nheader'), 'Execution provider is unavailable (HTTP 500)');
 assert.equal(api.providerFailure('Execution',500,'x'.repeat(201)), 'Execution provider is unavailable (HTTP 500)');
});
