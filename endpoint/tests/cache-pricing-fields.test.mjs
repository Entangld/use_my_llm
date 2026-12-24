import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/cache-pricing-fields.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
test('Gemini exposes the five-minute cache write rate independently of cache reads',()=>{
 assert.deepEqual(api.cacheWriteFields('gemini'),[{key:'cacheWrite5mPrice',label:'Cache write · 5 minutes'}]);
 assert.deepEqual(api.cacheWriteFields('openai').map(field=>field.key),['cacheWrite30mPrice','cacheWrite12hPrice']);
 assert.deepEqual(api.cacheWriteFields('anthropic').map(field=>field.key),['cacheWrite5mPrice','cacheWrite1hPrice']);
 assert.deepEqual(api.cacheWriteFields('unknown'),[]);
});
