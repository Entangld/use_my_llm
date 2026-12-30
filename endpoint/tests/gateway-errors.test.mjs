import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {protocol} from './load-stream.mjs';
const source=ts.transpileModule(readFileSync(new URL('../lib/native-providers.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports','require',source)(api,()=>protocol);
test('exposes actionable schema complexity errors without returning provider text',()=>{
 const diagnostic=api.publicProviderDiagnostic('The specified schema produces a constraint that has too much branching for serving. Sensitive provider data');
 assert.equal(diagnostic.code,'schema_too_complex');
 assert.match(diagnostic.message,/enums/);
 assert.ok(!diagnostic.message.includes('Sensitive provider data'));
});
test('does not expose unrecognized provider messages',()=>{
 assert.equal(api.publicProviderDiagnostic('secret private provider message'),null);
 assert.equal(api.publicProviderDiagnostic(undefined),null);
});
