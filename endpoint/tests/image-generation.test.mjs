import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

function load(fetch) {
 const source=ts.transpileModule(readFileSync(new URL('../lib/image-generation.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const api={};new Function('exports','fetch',source)(api,fetch);return api;
}
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a99sAAAAASUVORK5CYII=';

test('image generation accepts OpenAI and Gemini images',async()=>{
 for(const provider of ['openai','gemini']){
  const api=load(async()=>Response.json(provider==='openai'?{data:[{b64_json:image}]}:{candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:image}}]}}]}));
  assert.equal(await api.generateImage(provider,'model','prompt'),image);
 }
});

test('reports HTTP status and rate-limit category without provider response content',async()=>{
 const api=load(async()=>new Response('secret provider details',{status:429}));
 await assert.rejects(api.generateImage('openai','model','prompt'),error=>{
  assert.equal(api.imageFailureReason(error),'Image provider returned HTTP 429 (rate limit or quota exceeded)');return true;
 });
});

test('distinguishes timeouts, missing images, invalid formats and invalid JSON',async()=>{
 const cases=[
  [async()=>{throw new DOMException('raw timeout detail','TimeoutError')},'Image provider timed out'],
  [async()=>Response.json({candidates:[]}), 'Image provider returned no image'],
  [async()=>new Response('not json'), 'Image provider returned invalid JSON'],
  [async()=>Response.json(null),'Image provider returned an invalid response'],
 ];
 for(const [fetch,reason] of cases){
  const api=load(fetch);
  await assert.rejects(api.generateImage('openai','model','prompt'),error=>{assert.equal(api.imageFailureReason(error),reason);return true});
 }
});

test('unexpected errors never reveal raw error details',()=>{
 const api=load(async()=>{});
 assert.equal(api.imageFailureReason(new Error('credential or prompt contents')),'Image generation failed due to an internal error');
});


test('unwraps fetch cause chains and aggregate network errors without leaking messages',()=>{
 const api=load(async()=>{});
 const error=new TypeError('fetch failed',{cause:new AggregateError([
  Object.assign(new Error('sensitive URL and credential'),{code:'ECONNRESET'}),
  Object.assign(new Error('private provider message'),{code:'UND_ERR_HEADERS_TIMEOUT'}),
 ])});
 assert.equal(api.imageFailureDetails(error).type,'TypeError');
 assert.deepEqual(api.imageFailureDetails(error).codes,['ECONNRESET','UND_ERR_HEADERS_TIMEOUT']);
 assert.equal(api.imageFailureReason(error),'Image provider connection was reset (ECONNRESET); timed out waiting for response headers (UND_ERR_HEADERS_TIMEOUT)');
 assert.equal(api.imageFailureReason(new TypeError('fetch failed')),'Image provider network request failed (no network error code available)');
});

test('rejects malformed Gemini parts without an internal TypeError',async()=>{
 const api=load(async()=>Response.json({candidates:[{content:{parts:{invalid:true}}}]}));
 await assert.rejects(api.generateImage('gemini','model','prompt'),error=>{
  assert.equal(api.imageFailureReason(error),'Image provider returned no image');return true;
 });
});


test('recognizes non-Error objects and error types outside the old whitelist',()=>{
 const api=load(async()=>{});
 const crossRealm={name:'TypeError',message:'fetch failed',cause:{name:'ConnectTimeoutError',code:'UND_ERR_CONNECT_TIMEOUT',message:'Connection timed out'}};
 assert.equal(api.imageFailureDetails(crossRealm).type,'TypeError');
 assert.equal(api.imageFailureReason(crossRealm),'Image provider connection timed out (UND_ERR_CONNECT_TIMEOUT)');
 assert.equal(api.imageFailureDetails(new RangeError('Maximum call stack size exceeded')).type,'RangeError');
 assert.equal(api.imageFailureDetails(new RangeError('Maximum call stack size exceeded')).causes[0].message,'Maximum call stack size exceeded');
});

test('redacts credentials and URLs from server-side diagnostic messages',()=>{
 const api=load(async()=>{}),previous=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY='test-provider-secret';
 try{
  const details=api.imageFailureDetails({name:'FetchError',message:'Failed https://provider.example/?key=secret Bearer token sk-othersecret test-provider-secret'});
  const text=JSON.stringify(details);
  for(const secret of ['key=secret','Bearer token','sk-othersecret','test-provider-secret'])assert.ok(!text.includes(secret));
 }finally{if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;}
});


test('passes provider image data through without validating its contents',async()=>{
 const payload='unvalidated-provider-payload';
 const api=load(async()=>Response.json({data:[{b64_json:payload}]}));
 assert.equal(await api.generateImage('openai','model','prompt'),payload);
});

test('records stack frames to locate internal failures without including the raw first line',()=>{
 const api=load(async()=>{});
 const error=new RangeError('Maximum call stack size exceeded');
 const details=api.imageFailureDetails(error);
 assert.match(details.causes[0].stack,/at /);
 assert.ok(!details.causes[0].stack.includes('RangeError:'));
});
