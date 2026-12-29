import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(path) {
 const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
 const exports = {};
 new Function('exports', source)(exports);
 return exports;
}
const { validChunk, validFilename, uniqueFilename, displayUniqueFilenames, CHUNK_SIZE } = load('../lib/context-files.ts');
const { uploadContextToProvider, contextFileExists, deleteContextFromProvider } = load('../lib/context-providers.ts');

test('validates PDF names, chunk sizes, indexes and PDF signature', () => {
 assert.equal(validFilename('report.pdf'), true);
 assert.equal(validFilename('../report.pdf'), false);
 assert.equal(validFilename('report.txt'), false);
 const pdf = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(CHUNK_SIZE - 5, 1), Buffer.from('last')]);
 assert.equal(validChunk(pdf.subarray(0, CHUNK_SIZE), 0, pdf.length), true);
 assert.equal(validChunk(pdf.subarray(CHUNK_SIZE), 1, pdf.length), true);
 assert.equal(validChunk(Buffer.from('bad header'), 0, 10), false);
 assert.equal(validChunk(Buffer.from('last'), 2, pdf.length), false);
 assert.equal(validChunk(Buffer.from('too short'), 0, pdf.length), false);
});

test('adds an available index before the PDF extension', () => {
 assert.equal(uniqueFilename('report.pdf', []),'report.pdf');
 assert.equal(uniqueFilename('report.pdf', ['report.pdf','report (2).pdf']),'report (3).pdf');
 assert.equal(uniqueFilename('report.PDF', ['report.PDF']),'report (2).PDF');
 const longName='x'.repeat(251)+'.pdf';
 const result=uniqueFilename(longName,[longName]);
 assert.equal(result.length,255);
 assert.ok(validFilename(result));
});

test('labels older duplicate files without colliding with existing names', () => {
 const files=[{id:'2',filename:'report.pdf',created_at:'2026-01-02'},{id:'1',filename:'report.pdf',created_at:'2026-01-01'},{id:'3',filename:'report (2).pdf',created_at:'2026-01-03'}];
 assert.deepEqual(displayUniqueFilenames(files).map(file=>file.filename),['report (3).pdf','report.pdf','report (2).pdf']);
 assert.equal(files[0].filename,'report.pdf');
});

test('uploads PDFs to OpenAI and Anthropic with their file API options', async () => {
 const oldFetch = globalThis.fetch, oldOpenAI = process.env.OPENAI_API_KEY, oldAnthropic = process.env.ANTHROPIC_API_KEY;
 const seen = [];
 try {
  process.env.OPENAI_API_KEY = 'openai-test'; process.env.ANTHROPIC_API_KEY = 'anthropic-test';
  globalThis.fetch = async (url, options) => { seen.push({ url, options }); return Response.json({ id: 'file_test' }); };
  const pdf = Buffer.from('%PDF-test');
  assert.equal((await uploadContextToProvider('openai', 'file.pdf', pdf)).fileId, 'file_test');
  assert.equal((await uploadContextToProvider('anthropic', 'file.pdf', pdf)).fileId, 'file_test');
  assert.equal(seen[0].options.body.get('purpose'), 'user_data');
  assert.equal(seen[0].options.body.get('file').type, 'application/pdf');
  assert.equal(seen[1].options.headers['anthropic-beta'], 'files-api-2025-04-14');
  assert.equal(seen[1].options.headers['x-api-key'], 'anthropic-test');
 } finally { globalThis.fetch = oldFetch; if (oldOpenAI === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldOpenAI; if (oldAnthropic === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = oldAnthropic; }
});

test('uploads PDFs to Gemini through its resumable file endpoint', async () => {
 const oldFetch = globalThis.fetch, oldKey = process.env.GEMINI_API_KEY, requests = [];
 try {
  process.env.GEMINI_API_KEY = 'gemini-test';
  globalThis.fetch = async (url, options) => { requests.push({ url, options }); return requests.length === 1 ? new Response(null, { status: 200, headers: { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=abc' } }) : Response.json({ file: { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', expirationTime: '2030-01-01T00:00:00Z' } }); };
  const file = await uploadContextToProvider('gemini', 'a.pdf', Buffer.from('%PDF-data'));
  assert.equal(file.fileId, 'files/abc');
  assert.equal(file.uri, 'https://generativelanguage.googleapis.com/v1beta/files/abc');
  assert.equal(file.expiresAt, '2030-01-01T00:00:00.000Z');
  assert.equal(requests[0].options.headers['X-Goog-Upload-Command'], 'start');
  assert.equal(requests[1].options.headers['X-Goog-Upload-Command'], 'upload, finalize');
 } finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey; }
});

test('refuses an untrusted Gemini upload URL without sending credentials', async () => {
 const oldFetch = globalThis.fetch, oldKey = process.env.GEMINI_API_KEY;
 let calls = 0;
 try {
  process.env.GEMINI_API_KEY = 'gemini-test';
  globalThis.fetch = async () => { calls++; return new Response(null, { headers: { 'x-goog-upload-url': 'https://example.com/upload' } }); };
  await assert.rejects(uploadContextToProvider('gemini', 'a.pdf', Buffer.from('%PDF-data')), /invalid upload URL/);
  assert.equal(calls, 1);
 } finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey; }
});

test('checks and deletes provider copies without exposing raw provider errors', async () => {
 const oldFetch = globalThis.fetch, oldKey = process.env.OPENAI_API_KEY, calls = [];
 try {
  process.env.OPENAI_API_KEY = 'test';
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return new Response(null, { status: calls.length === 1 ? 200 : 404 }); };
  assert.equal(await contextFileExists('openai', 'file_123'), true);
  await deleteContextFromProvider('openai', 'file_123');
  assert.equal(calls[1].options.method, 'DELETE');
  assert.equal(calls[1].url, 'https://api.openai.com/v1/files/file_123');
  await assert.rejects(deleteContextFromProvider('openai', '../bad'), /invalid file ID/);
 } finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});
