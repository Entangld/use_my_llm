import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
 const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
 const exports = {};
 new Function('exports', 'require', source)(exports, name => name in dependencies ? dependencies[name] : require(name));
 return exports;
}

test('context upload, provider synchronization and deletion work with PostgreSQL', { skip: !process.env.CONTEXT_TEST_DATABASE_URL, timeout: 30000 }, async () => {
 const schema = 'context_test_' + randomUUID().replaceAll('-', '');
 const admin = new pg.Pool({ connectionString: process.env.CONTEXT_TEST_DATABASE_URL });
 await admin.query(`CREATE SCHEMA ${schema}`);
 const pool = new pg.Pool({ connectionString: process.env.CONTEXT_TEST_DATABASE_URL, options: `-c search_path=${schema}` });
 try {
  await pool.query('CREATE TABLE uml_endpoints(id text PRIMARY KEY)');
  await pool.query('CREATE TABLE uml_context_auto_map(id integer PRIMARY KEY,provider text,model text,use_override boolean,threshold_percent integer,detailed boolean)');
  await pool.query(readFileSync(new URL('../scripts/context-schema.sql', import.meta.url), 'utf8'));
  await pool.query(readFileSync(new URL('../scripts/context-access-schema.sql', import.meta.url), 'utf8'));
  await pool.query("INSERT INTO uml_endpoints(id,file_access) VALUES('one','selected'),('two','selected'),('all','all')");
  const contextFiles = load('../lib/context-files.ts');
  let authenticated = true;
  let uploads = 0;
  let failDelete = true;
  const auth = { isAdmin: async () => authenticated };
  const db = { pool };
  const providerLib = {
   uploadContextToProvider: async provider => { uploads++; if (provider === 'gemini') throw Error('provider failed'); return { fileId: `file_${provider}`, uri: null, expiresAt: null }; },
   contextFileExists: async () => true,
   deleteContextFromProvider: async provider => { if (provider === 'anthropic' && failDelete) throw Error('offline'); },
  };
  const create = load('../app/api/context/route.ts', { '../../../lib/auth': auth, '../../../lib/db': db, '../../../lib/context-files': contextFiles, '../../../lib/providers': { providerAvailability: () => ({ openai: true, anthropic: true, gemini: true, ollama: false }) } });
  const chunk = load('../app/api/context/[id]/chunks/route.ts', { '../../../../../lib/auth': auth, '../../../../../lib/db': db, '../../../../../lib/context-files': contextFiles });
  const complete = load('../app/api/context/[id]/complete/route.ts', { '../../../../../lib/auth': auth, '../../../../../lib/db': db, '../../../../../lib/context-files': contextFiles, '../map/route': {POST:async()=>Response.json({scheduled:true},{status:202})} });
  const sync = load('../app/api/context/[id]/providers/[provider]/route.ts', { '../../../../../../lib/auth': auth, '../../../../../../lib/db': db, '../../../../../../lib/context-files': contextFiles, '../../../../../../lib/providers': { available: () => true }, '../../../../../../lib/context-providers': providerLib });
  const remove = load('../app/api/context/[id]/route.ts', { '../../../../lib/auth': auth, '../../../../lib/db': db, '../../../../lib/context-files': contextFiles, '../../../../lib/context-providers': providerLib });
  const request = (method, data) => new Request('http://localhost', { method, ...(data === undefined ? {} : { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }) });
  authenticated = false;
  assert.equal((await create.GET(request('GET'))).status, 401);
  authenticated = true;
  const bytes = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(contextFiles.CHUNK_SIZE + 15, 42)]);
  const created = await create.POST(request('POST', { filename: 'report.pdf', size: bytes.length }));
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const params = { params: Promise.resolve({ id }) };
  const chunkRequest = (index, body, contentType = 'application/octet-stream') => new Request(`http://localhost?index=${index}`, { method: 'PUT', headers: { 'Content-Type': contentType }, body });
  const first = bytes.subarray(0, contextFiles.CHUNK_SIZE);
  assert.equal((await complete.POST(request('POST'), params)).status, 409);
  assert.equal((await chunk.PUT(chunkRequest(0, first), params)).status, 200);
  assert.equal((await chunk.PUT(chunkRequest(0, first), params)).status, 200);
  const corrupt = Buffer.from(first); corrupt[corrupt.length - 1] = 255;
  assert.equal((await chunk.PUT(chunkRequest(0, corrupt), params)).status, 409);
  assert.equal((await chunk.PUT(chunkRequest(0, first, 'application/json'), params)).status, 415);
  assert.equal((await chunk.PUT(chunkRequest('invalid', first), params)).status, 400);
  assert.equal((await chunk.PUT(chunkRequest(0, Buffer.alloc(contextFiles.CHUNK_SIZE + 1)), params)).status, 413);
  assert.equal((await chunk.PUT(chunkRequest(1, bytes.subarray(contextFiles.CHUNK_SIZE)), params)).status, 200);
  assert.equal((await complete.POST(request('POST'), params)).status, 200);
  for (const provider of ['openai', 'anthropic']) assert.equal((await sync.POST(request('POST'), { params: Promise.resolve({ id, provider }) })).status, 200);
  assert.equal((await sync.POST(request('POST'), { params: Promise.resolve({ id, provider: 'openai' }) })).status, 200);
  assert.equal(uploads, 2);
  assert.equal((await sync.POST(request('POST'), { params: Promise.resolve({ id, provider: 'gemini' }) })).status, 502);
  assert.equal((await (await create.GET(request('GET'))).json()).files[0].providers.length, 2);
  const access = load('../lib/context-access.ts', { './db': db, './context-providers': providerLib });
  await pool.query("INSERT INTO uml_endpoint_context_files(endpoint_id,file_id) VALUES('one',$1)", [id]);
  assert.equal((await access.accessibleFiles('one','selected')).length, 1);
  assert.equal((await access.accessibleFiles('two','selected')).length, 0);
  assert.equal((await access.accessibleFiles('all','all')).length, 1);
  assert.equal((await access.accessibleFiles('one','none')).length, 0);
  assert.equal((await access.accessibleFiles('two','selected',[id])).length, 0);
  const api = load('../app/e/[id]/v1/files/route.ts', {
   '../../../../../lib/common': { authorize: async (endpoint, req) => req.headers.get('authorization') === 'Bearer valid' ? {file_access: endpoint === 'one' ? 'selected' : 'none'} : null, cors: () => ({}), originAllowed: () => false },
   '../../../../../lib/context-access': access, '../../../../../lib/db': db, '../../../../../lib/context-files': contextFiles,
  });
  const fileParams={params:Promise.resolve({id:'one'})};
  assert.equal((await api.GET(new Request('http://localhost'),fileParams)).status,401);
  const listing=await api.GET(new Request('http://localhost',{headers:{authorization:'Bearer valid'}}),fileParams);
  assert.deepEqual((await listing.json()).data.map(f=>[f.id,f.filename]),[[id,'report.pdf']]);
  assert.deepEqual(access.parseFileInput([{role:'user',content:[{type:'input_text',text:'Summarize'},{type:'input_file',file_id:id}]}]),[{type:'input_text',text:'Summarize'},{type:'input_file',file_id:id}]);
  assert.equal(access.parseFileInput([{role:'user',content:[{type:'input_file',file_id:'file_foreign'}]}]),null);
  assert.equal(access.parseFileInput([{role:'user',content:[{type:'input_file',file_id:id,file_url:'https://example.com'}]}]),null);
  assert.equal((await access.providerFile(id,'openai')).fileId,'file_openai');
  assert.equal((await remove.DELETE(request('DELETE'), params)).status, 502);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM uml_context_files')).rows[0].count, 1);
  failDelete = false;
  assert.equal((await remove.DELETE(request('DELETE'), params)).status, 200);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM uml_context_chunks')).rows[0].count, 0);
 } finally {
  await pool.end();
  await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
 }
});
