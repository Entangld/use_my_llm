import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/context-map-progress.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
test('progress includes indexing and domain review as two stages',()=>{assert.equal(api.detailedMapProgress('index',0,100,0,0),0);assert.equal(api.detailedMapProgress('index',50,100,0,0),25);assert.equal(api.detailedMapProgress('index',100,100,0,0),50);assert.equal(api.detailedMapProgress('review',100,100,1,4),63);assert.equal(api.detailedMapProgress('review',100,100,4,4),100)});
test('progress handles missing counts and clamps out of range values',()=>{assert.equal(api.detailedMapProgress('index',10,0,0,0),0);assert.equal(api.detailedMapProgress('review',0,0,0,0),50);assert.equal(api.detailedMapProgress('index',200,100,0,0),50);assert.equal(api.detailedMapProgress('review',0,0,8,4),100)});
