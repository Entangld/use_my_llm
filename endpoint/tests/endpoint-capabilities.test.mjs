import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../app/api/endpoints/[id]/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let saved;
const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return {rowCount:saved?1:0,rows:saved?[saved]:[]};if(sql.includes('UPDATE uml_endpoints SET execution_provider')){saved={...saved,execution_provider:args[1],execution_model:args[2],image_provider:args[3],image_model:args[4]};return {rowCount:1,rows:[{id:'id'}]}};throw Error('Unexpected query')}};
const api={};
const mocks={'../../../../lib/auth':{isAdmin:async()=>true},'../../../../lib/db':{pool},'../../../../lib/models':{modelExists:async()=>true},'../../../../lib/terms-review':{checkTerms:async()=>null},'../../../../lib/endpoint-execution':{validateExecution:body=>body.webSearch&&body.executionProvider==='ollama'?null:body}};
new Function('exports','require',source)(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
const base={executionProvider:'openai',executionModel:'model',structuredOutputs:true,webSearch:true,imageProvider:'openai',imageModel:'image'};
function request(body){return {headers:new Headers(),json:async()=>body}}
const params={params:Promise.resolve({id:'id'})};
function reset(){saved={structured_outputs:true,web_search:true,image_provider:'openai',image_model:'image'}}
test('model change retains capability settings',async()=>{reset();const response=await api.PATCH(request({...base,executionProvider:'gemini',executionModel:'new',imageProvider:'gemini',imageModel:'new-image'}),params);assert.equal(response.status,200);assert.equal(saved.structured_outputs,true);assert.equal(saved.web_search,true);assert.equal(saved.image_model,'new-image')});
test('rejects changes to any existing capability',async()=>{for(const change of [{structuredOutputs:false},{webSearch:false},{imageProvider:null,imageModel:null}]){reset();const result=await api.PATCH(request({...base,...change}),params);assert.equal(result.status,400);assert.equal(saved.image_provider,'openai')}});
test('cannot enable image generation for endpoint created without it',async()=>{reset();saved.image_provider=null;saved.image_model=null;const result=await api.PATCH(request(base),params);assert.equal(result.status,400)});
test('rejects incompatible model and unconfigured legacy capabilities',async()=>{reset();assert.equal((await api.PATCH(request({...base,executionProvider:'ollama'}),params)).status,400);saved.web_search=null;assert.equal((await api.PATCH(request(base),params)).status,409)});
