import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import pg from 'pg';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(path,mocks={}){const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exports={};new Function('exports','require',code)(exports,name=>name in mocks?mocks[name]:require(name));return exports;}
test('usage ledger snapshots prices and totals calls in the selected timezone',{skip:!process.env.CONTEXT_TEST_DATABASE_URL},async()=>{
 const schema='usage_test_'+randomUUID().replaceAll('-','');const admin=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL});await admin.query(`CREATE SCHEMA ${schema}`);
 const pool=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL,options:`-c search_path=${schema}`});
 try {
  await pool.query(`CREATE TABLE uml_logs(id text PRIMARY KEY,domain text,created_at timestamptz NOT NULL DEFAULT now(),guard_model text,execution_model text,request jsonb NOT NULL DEFAULT '{}');
  CREATE TABLE uml_models(provider text,model text,input_price numeric,output_price numeric,cache_read_price numeric,cache_write_5m_price numeric,cache_write_1h_price numeric,cache_write_30m_price numeric,cache_write_12h_price numeric,reasoning_supported boolean,reasoning_pricing text,reasoning_price numeric,web_search_price numeric,web_search_unit text,long_context_pricing jsonb);
  INSERT INTO uml_models VALUES('openai','model',1,10,0.1,NULL,NULL,1.25,2.5,true,'output',NULL,10,'calls',NULL);
  INSERT INTO uml_logs(id) VALUES('request-1'),('old-untracked');`);
  await pool.query(readFileSync(new URL('../scripts/model-usage-schema.sql',import.meta.url),'utf8'));
  await pool.query(readFileSync(new URL('../scripts/context-map-activity-schema.sql',import.meta.url),'utf8'));
  await pool.query(readFileSync(new URL('../scripts/activity-request-type-schema.sql',import.meta.url),'utf8'));
  const helpers=load('../lib/model-usage.ts');const tracking=load('../lib/cost-tracking.ts',{'./db':{pool},'./model-usage':helpers});
  const raw={usage:{input_tokens:12000,output_tokens:500,output_tokens_details:{reasoning_tokens:100},input_tokens_details:{cached_tokens:4000,cache_write_tokens:7000,cache_write_tokens_details:{ttl_30m_tokens:3000,ttl_12h_tokens:4000}}},tool_usage:{web_search:{num_requests:2}}};
  await tracking.withTrackedUsage({provider:'openai',model:'model',operation:'responses',logId:'request-1',search:true},async record=>record(raw));
  const screening=load('../lib/screening.ts',{'./db':{pool},'./providers':{available:()=>true},'./native-providers':{},'./cost-tracking':tracking});
  const originalFetch=globalThis.fetch;
  try {
   globalThis.fetch=async()=>Response.json({choices:[{message:{content:JSON.stringify({verdict:'allowed',reason:'ok'})}}],usage:{prompt_tokens:100,completion_tokens:50,prompt_tokens_details:{cached_tokens:0,cache_write_tokens:0}}});
   const verdict=await screening.screen({input:'test'},{guardProvider:'openai',guardModel:'model',terms:'allow'},'request-1');assert.equal(verdict.verdict,'allowed');
  } finally {globalThis.fetch=originalFetch;}
  await pool.query("UPDATE uml_models SET input_price=999,cache_read_price=999");
  await tracking.withTrackedUsage({provider:'unknown',model:'unknown',operation:'terms_review'},async record=>record({}));
  await assert.rejects(tracking.withTrackedUsage({provider:'openai',model:'model',operation:'model_test'},async()=>{throw Error('cancelled')}));
  const originalError=console.error;try{console.error=()=>{};const output=await tracking.withTrackedUsage({provider:'gemini',model:'unknown',operation:'model_test',search:true},async record=>{await record({usageMetadata:{promptTokenCount:1,candidatesTokenCount:1},candidates:'invalid'});return 'result';});assert.equal(output,'result');}finally{console.error=originalError;}
  const activityRequest=load('../lib/activity-request.ts');
  const api=load('../app/api/logs/route.ts',{'../../../lib/auth':{isAdmin:async()=>true},'../../../lib/db':{pool},'../../../lib/activity-request':activityRequest});
  const response=await api.GET({headers:new Headers(),url:'https://example.com/api/logs'});assert.equal(response.status,200);const data=await response.json();
  const row=data.logs.find(l=>l.id==='request-1');assert.equal(row.usage.length,2);assert.equal(Number(row.usage[0].estimated_cost),0.04015);assert.equal(row.usage[1].operation,'guard');assert.equal(Number(row.usage[1].estimated_cost),0.0006);assert.equal(row.usage[0].price_snapshot.inputPrice,1);assert.equal(row.usage[0].cache_read_tokens,4000);assert.equal(row.usage[0].cache_write_30m_tokens,3000);
  assert.equal(data.internal.length,3);assert.ok(data.internal.some(u=>u.operation==='terms_review'));assert.ok(data.internal.some(u=>u.status==='unavailable'));
  const today=data.totals.find(t=>t.period==='today');assert.equal(today.calls,5);assert.equal(today.priced,2);assert.equal(today.incomplete,3);assert.equal(today.untracked,1);assert.ok(Math.abs(today.total-0.04075)<1e-12);assert.equal(data.timezone,'UTC');
  await pool.query("UPDATE uml_logs SET domain='example.com' WHERE id='request-1'");
  await pool.query("INSERT INTO uml_logs(id,domain,request_type,request) VALUES('image-request','other.example','image','{}')");
  await pool.query("INSERT INTO uml_model_usage(id,log_id,operation,provider,model,estimated_cost) VALUES($1,'image-request','guard','openai','model',2),($2,'image-request','images','openai','model',5),($3,NULL,'model_test','openai','model',3)",[randomUUID(),randomUUID(),randomUUID()]);
  const split=(await (await api.GET({headers:new Headers(),url:'https://example.com/api/logs'})).json()).totals.find(t=>t.period==='today');
  assert.ok(Math.abs(split.text_cost-0.04075)<1e-12);assert.equal(split.image_cost,7);assert.equal(split.other_cost,3);
  const filtered=await (await api.GET({headers:new Headers(),url:'https://example.com/api/logs?domain=example.com'})).json();
  assert.deepEqual(filtered.logs.map(log=>log.id),['request-1']);assert.equal(filtered.internal.length,0);assert.ok(Math.abs(filtered.totals.find(t=>t.period==='today').total-0.04075)<1e-12);assert.equal(filtered.totals.find(t=>t.period==='today').calls,2);assert.deepEqual(filtered.domains,['example.com','other.example']);
  await pool.query(`INSERT INTO uml_model_usage(id,operation,provider,model,status,estimate_complete,estimated_cost,created_at) SELECT $1,'model_test','openai','model','reported',true,7,LEAST(date_trunc('day',now() AT TIME ZONE 'Pacific/Kiritimati') AT TIME ZONE 'Pacific/Kiritimati',date_trunc('day',now() AT TIME ZONE 'Europe/London') AT TIME ZONE 'Europe/London') + abs(extract(epoch from ((date_trunc('day',now() AT TIME ZONE 'Pacific/Kiritimati') AT TIME ZONE 'Pacific/Kiritimati')-(date_trunc('day',now() AT TIME ZONE 'Europe/London') AT TIME ZONE 'Europe/London')))) * interval '0.5 seconds'`,[randomUUID()]);
  const internalOnly=await (await api.GET({headers:new Headers(),url:'https://example.com/api/logs?scope=internal'})).json();assert.equal(internalOnly.logs.length,0);assert.equal(internalOnly.internal.length,5);assert.ok(internalOnly.totals.find(t=>t.period==='today').calls>=4);
  const east=await (await api.GET({headers:new Headers(),url:'https://example.com/api/logs?timezone=Pacific%2FKiritimati'})).json();
  const west=await (await api.GET({headers:new Headers(),url:'https://example.com/api/logs?timezone=Europe%2FLondon'})).json();
  assert.equal(east.timezone,'Pacific/Kiritimati');assert.ok(Math.abs(Math.abs(west.totals.find(t=>t.period==='today').total-east.totals.find(t=>t.period==='today').total)-7)<1e-12);
  assert.equal((await api.GET({headers:new Headers(),url:'https://example.com/api/logs?timezone=Not%2FAZone'})).status,400);
  for(const result of [east,west])for(const period of ['today','week','month']){const unit=period==='today'?'day':period;const expected=await pool.query(`SELECT COALESCE(SUM(estimated_cost),0)::float8 AS total FROM uml_model_usage WHERE created_at>=date_trunc($2,now() AT TIME ZONE $1) AT TIME ZONE $1`,[result.timezone,unit]);assert.equal(result.totals.find(t=>t.period===period).total,expected.rows[0].total);} 
 } finally {await pool.end();await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}
});
