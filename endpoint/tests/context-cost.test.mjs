import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/context-cost.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
test('file estimate switches to full long-context input rate above threshold',()=>{
 const tier={mode:'tier',threshold:1000,inputPrice:4};
 assert.deepEqual(api.contextFileEstimate(1000,2,tier),{estimatedCost:0.002,context:'Short'});
 assert.deepEqual(api.contextFileEstimate(1001,2,tier),{estimatedCost:0.004004,context:'Long'});
});
test('unknown counts, thresholds or long rates do not invent estimates',()=>{
 assert.equal(api.contextFileEstimate(100,2,null).estimatedCost,null);
 assert.equal(api.contextFileEstimate(null,2,{mode:'none'}).estimatedCost,null);
 assert.equal(api.contextFileEstimate(101,2,{mode:'tier',threshold:100}).estimatedCost,null);
 assert.equal(api.contextFileEstimate(100,0,{mode:'none'}).estimatedCost,0);
});
