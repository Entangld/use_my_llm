import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import pg from 'pg';
import ts from 'typescript';
const require=createRequire(import.meta.url);
test('pricing migration and API preserve legacy values and save optional rates', {skip:!process.env.CONTEXT_TEST_DATABASE_URL},async()=>{
 const schema='pricing_test_'+randomUUID().replaceAll('-','');const admin=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL});await admin.query(`CREATE SCHEMA ${schema}`);
 const pool=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL,options:`-c search_path=${schema}`});
 try {
  await pool.query("CREATE TABLE uml_models(provider text NOT NULL, model text NOT NULL, kind text NOT NULL, input_price numeric NOT NULL, output_price numeric NOT NULL, PRIMARY KEY(provider,model))");
  await pool.query("INSERT INTO uml_models VALUES('openai','test','text',1,2)");
  for(let i=0;i<2;i++)for(const name of ['migrate-model-pricing.mjs','migrate-model-cache-pricing.mjs']){const script=new URL('../scripts/'+name,import.meta.url);const run=spawnSync(process.execPath,[script.pathname],{encoding:'utf8',env:{...process.env,DATABASE_URL:process.env.CONTEXT_TEST_DATABASE_URL,PGOPTIONS:`-c search_path=${schema}`}});assert.equal(run.status,0,run.stderr);}
  const source=ts.transpileModule(readFileSync(new URL('../app/api/models/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mocks={'../../../lib/auth':{isAdmin:async()=>true},'../../../lib/db':{pool},'../../../lib/providers':{available:()=>true},'../test-model/route':{POST:async()=>Response.json({passed:true})},'../../../lib/image-generation':{generateImage:async()=>({})},'../../../lib/cost-tracking':{withTrackedUsage:async(_context,run)=>run(async()=>{})}};
  const api={};new Function('exports','require',source)(api,name=>name in mocks?mocks[name]:require(name));
  const body={provider:'openai',model:'test',inputPrice:1,outputPrice:2,reasoningSupported:true,reasoningPricing:'output',reasoningPrice:null,webSearchSupported:true,webSearchPrice:10,webSearchUnit:'calls',cacheReadPrice:0.25,cacheWrite30mPrice:1.5};
  const req={headers:new Headers(),json:async()=>body};assert.equal((await api.PATCH(req)).status,200);
  const rows=await (await api.GET(req)).json();assert.equal(rows[0].reasoningPricing,'output');assert.equal(rows[0].webSearchPrice,10);assert.equal(rows[0].webSearchUnit,'calls');
  const legacy={headers:new Headers(),json:async()=>({provider:'openai',model:'test',inputPrice:3,outputPrice:4})};assert.equal((await api.PATCH(legacy)).status,200);
  const after=await (await api.GET(req)).json();assert.equal(after[0].inputPrice,3);assert.equal(after[0].reasoningSupported,true);assert.equal(after[0].webSearchPrice,10);assert.equal(after[0].cacheReadPrice,0.25);assert.equal(after[0].cacheWrite30mPrice,1.5);assert.equal(after[0].cacheWrite12hPrice,null);
  const partial={headers:new Headers(),json:async()=>({provider:'openai',model:'test',inputPrice:3,outputPrice:4,cacheReadPrice:0})};assert.equal((await api.PATCH(partial)).status,200);const updated=await (await api.GET(req)).json();assert.equal(updated[0].cacheReadPrice,0);assert.equal(updated[0].cacheWrite30mPrice,1.5);
  const create={headers:new Headers(),url:'http://localhost',json:async()=>({provider:'openai',model:'new',kind:'text',inputPrice:1,outputPrice:2,cacheReadPrice:0.12,cacheWrite12hPrice:4})};assert.equal((await api.POST(create)).status,200);const all=await (await api.GET(req)).json();const added=all.find(model=>model.model==='new');assert.equal(added.cacheReadPrice,0.12);assert.equal(added.cacheWrite12hPrice,4);assert.equal(added.cacheWrite30mPrice,null);
  await pool.query("INSERT INTO uml_models(provider,model,kind,input_price,output_price) VALUES('gemini','gemini-4-neon','text',1,2)");const gemini={headers:new Headers(),json:async()=>({provider:'gemini',model:'gemini-4-neon',inputPrice:1,outputPrice:2,cacheReadPrice:0.05,cacheWrite5mPrice:1.25})};assert.equal((await api.PATCH(gemini)).status,200);const geminiRows=await (await api.GET(req)).json();const entry=geminiRows.find(model=>model.provider==='gemini');assert.equal(entry.cacheReadPrice,0.05);assert.equal(entry.cacheWrite5mPrice,1.25);
 } finally {await pool.end();await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}
});
