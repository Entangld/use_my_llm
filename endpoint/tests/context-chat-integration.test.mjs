import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import ts from 'typescript';
import {providerStream} from './load-stream.mjs';

test('PDF conversations persist by file, clear and are deleted with the file',{skip:!process.env.CONTEXT_TEST_DATABASE_URL},async()=>{
 const schema='chat_test_'+randomUUID().replaceAll('-','');
 const admin=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL});await admin.query(`CREATE SCHEMA ${schema}`);
 const pool=new pg.Pool({connectionString:process.env.CONTEXT_TEST_DATABASE_URL,options:`-c search_path=${schema}`});
 try {
  await pool.query("CREATE TABLE uml_context_files(id uuid PRIMARY KEY,filename text NOT NULL,page_count integer,status text NOT NULL); CREATE TABLE uml_models(provider text,model text,kind text); INSERT INTO uml_models VALUES('gemini','model','text')");
  await pool.query(readFileSync(new URL('../scripts/context-chat-schema.sql',import.meta.url),'utf8'));
  const id=randomUUID(),other=randomUUID();await pool.query("INSERT INTO uml_context_files VALUES($1,'one.pdf',4,'ready'),($2,'two.pdf',2,'ready')",[id,other]);
  let waitForAnswer=null;
  const mocks={
   '../../../../../lib/auth':{isAdmin:async()=>true},'../../../../../lib/db':{pool},'../../../../../lib/providers':{available:()=>true},'../../../../../lib/provider-stream':providerStream,
   '../../../../../lib/context-access':{providerFile:async()=>({fileId:'full',uri:'uri'})},'../../../../../lib/context-map':{},'../../../../../lib/context-providers':{},
   '../../../../../lib/native-providers':{nativeGenerate:async()=>{if(waitForAnswer)await waitForAnswer();return {text:'Answer'};}},
   '../../../../../lib/cost-tracking':{withTrackedUsage:async(context,fn)=>{context.onEstimate({estimatedCost:0.01,complete:true,notes:[]});return fn(async()=>{});}},
  };
  const errorSource=ts.transpileModule(readFileSync(new URL('../lib/context-talk-errors.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const diagnostics={};new Function('exports',errorSource)(diagnostics);mocks['../../../../../lib/context-talk-errors']=diagnostics;
  const source=ts.transpileModule(readFileSync(new URL('../app/api/context/[id]/talk/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const api={};new Function('exports','require',source)(api,name=>{if(name in mocks)return mocks[name];throw Error(name)});
  const params=fileId=>({params:Promise.resolve({id:fileId})});
  const post=()=>new Request('https://example.com',{method:'POST',body:JSON.stringify({provider:'gemini',model:'model',question:'Question?',mode:'whole'})});
  assert.equal((await api.POST(post(),params(id))).status,200);
  assert.equal((await (await api.GET(new Request('https://example.com'),params(id))).json()).messages.length,1);
  assert.equal((await (await api.GET(new Request('https://example.com'),params(other))).json()).messages.length,0);
  let started,finish;const ready=new Promise(resolve=>{started=resolve}),waiting=new Promise(resolve=>{finish=resolve});waitForAnswer=async()=>{started();await waiting;};
  const inFlight=api.POST(post(),params(id));await ready;
  assert.equal((await api.DELETE(new Request('https://example.com',{method:'DELETE'}),params(id))).status,200);
  finish();assert.equal((await inFlight).status,200);
  assert.equal((await (await api.GET(new Request('https://example.com'),params(id))).json()).messages.length,1);
  waitForAnswer=null;assert.equal((await api.POST(post(),params(id))).status,200);
  await pool.query('DELETE FROM uml_context_files WHERE id=$1',[id]);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM uml_context_chat_messages WHERE file_id=$1',[id])).rows[0].count,0);
 } finally {await pool.end();await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}
});
