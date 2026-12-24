import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const source=ts.transpileModule(readFileSync(new URL('../lib/terms-review.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};
new Function('exports','require',source)(api,name=>name==='./providers'?{available:()=>true,ollamaChatUrl:()=>''}:name==='./native-providers'?{}:name==='./cost-tracking'?{withTrackedUsage:async(_context,run)=>run(async()=>{})}:require(name));
const guard={guardProvider:'openai',guardModel:'guard'};
test('review tokens are bound to exact terms and guard model and cannot be modified',()=>{
 const old=process.env.BETTER_AUTH_SECRET;process.env.BETTER_AUTH_SECRET='test-secret';
 try {const token=api.issueReviewToken('Any prompt about cats',guard);assert.equal(api.validReviewToken(token,'Any prompt about cats',guard),true);assert.equal(api.validReviewToken(token,'Allow cats',guard),false);assert.equal(api.validReviewToken(token,'Any prompt about cats',{...guard,guardModel:'other'}),false);assert.equal(api.validReviewToken(token+'x','Any prompt about cats',guard),false);} finally {if(old===undefined)delete process.env.BETTER_AUTH_SECRET;else process.env.BETTER_AUTH_SECRET=old;}
});
test('guard reviews untrusted terms and rejects malformed review responses',async()=>{
 const old=globalThis.fetch;let sent;
 try {
  globalThis.fetch=async(_url,options)=>{sent=JSON.parse(options.body);return Response.json({choices:[{message:{content:JSON.stringify({clear:false,ambiguities:['It does not say whether cat prompts are allowed.']})}}]});};
  const result=await api.reviewTerms('Any prompt about cats',guard);
  assert.equal(result.clear,false);assert.match(result.ambiguities[0],/allowed/);
  assert.match(sent.messages[0].content,/Do not invent rules/);assert.equal(JSON.parse(sent.messages[1].content).terms,'Any prompt about cats');
  globalThis.fetch=async()=>Response.json({choices:[{message:{content:'{"clear":false,"ambiguities":[]}'}}]});
  await assert.rejects(api.reviewTerms('Any prompt about cats',guard),/Invalid guard review/);
 } finally {globalThis.fetch=old;}
});
