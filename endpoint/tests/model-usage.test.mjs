import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/model-usage.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={};new Function('exports',source)(api);
const prices={inputPrice:1,outputPrice:10,cacheReadPrice:0.1,cacheWrite30mPrice:1.25,cacheWrite12hPrice:2.5,cacheWrite5mPrice:1.25,cacheWrite1hPrice:2,reasoningPricing:'output',reasoningSupported:true,webSearchPrice:10,webSearchUnit:'calls'};
test('OpenAI cached reads, both cache writes and search are billed without double counting',()=>{
 const raw={usage:{input_tokens:12000,output_tokens:500,output_tokens_details:{reasoning_tokens:100},input_tokens_details:{cached_tokens:4000,cache_write_tokens:7000,cache_write_tokens_details:{ttl_30m_tokens:3000,ttl_12h_tokens:4000}}},tool_usage:{web_search:{num_requests:2}}};
 const u=api.normalizeUsage('openai',raw,true);assert.equal(u.regularInputTokens,1000);assert.equal(u.reasoningTokens,100);const estimate=api.estimateUsage(u,prices,'openai');assert.ok(Math.abs(estimate.estimatedCost-0.04015)<1e-12);assert.equal(estimate.complete,true);
});
test('Anthropic input includes separate cache reads and writes and bills their individual rates',()=>{
 const u=api.normalizeUsage('anthropic',{usage:{input_tokens:1000,output_tokens:100,cache_read_input_tokens:4000,cache_creation_input_tokens:3000,cache_creation:{ephemeral_5m_input_tokens:2000,ephemeral_1h_input_tokens:1000},server_tool_use:{web_search_requests:1}}},true);
 assert.equal(u.inputTokens,8000);assert.equal(u.regularInputTokens,1000);const e=api.estimateUsage(u,prices,'anthropic');assert.ok(Math.abs(e.estimatedCost-0.0169)<1e-12);assert.equal(e.complete,true);
});
test('Gemini adds thought and tool input tokens and counts search queries',()=>{
 const u=api.normalizeUsage('gemini',{usageMetadata:{promptTokenCount:1000,toolUsePromptTokenCount:200,candidatesTokenCount:100,thoughtsTokenCount:50,cachedContentTokenCount:400},candidates:[{groundingMetadata:{webSearchQueries:['a','b']}}]},true);
 assert.equal(u.inputTokens,1200);assert.equal(u.outputTokens,150);assert.equal(u.reasoningTokens,50);assert.equal(u.searchQueries,2);const e=api.estimateUsage(u,{...prices,cacheWrite5mPrice:null,webSearchUnit:'queries'},'gemini');assert.ok(Math.abs(e.estimatedCost-0.02234)<1e-12);assert.equal(e.complete,true);
});
test('separately priced reasoning is removed from ordinary output',()=>{
 const u=api.normalizeUsage('openai',{usage:{input_tokens:100,output_tokens:1000,input_tokens_details:{cached_tokens:0,cache_write_tokens:0},output_tokens_details:{reasoning_tokens:600}}},false);
 const e=api.estimateUsage(u,{...prices,reasoningPricing:'separate',reasoningPrice:20},'openai');assert.ok(Math.abs(e.estimatedCost-0.0161)<1e-12);
});
test('missing usage, prices, and unavailable cache write breakdown remain incomplete',()=>{
 const u=api.normalizeUsage('openai',{usage:{input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:10,cache_write_tokens:20}}},false);const e=api.estimateUsage(u,{...prices,cacheReadPrice:null},'openai');assert.equal(e.complete,false);assert.ok(e.notes.some(x=>/Cached input price/.test(x)));assert.ok(e.notes.some(x=>/duration breakdown/.test(x)));
 const missing=api.estimateUsage(api.normalizeUsage('openai',{},true),null,'openai');assert.equal(missing.estimatedCost,null);assert.equal(missing.complete,false);
});
test('long-context pricing uses the full request only above the input threshold',()=>{
 const tier={mode:'tier',threshold:1000,inputPrice:3,outputPrice:20,cacheReadPrice:0.3,cacheWrite5mPrice:4,cacheWrite1hPrice:5};
 const p={...prices,longContextPricing:tier};
 const make=n=>api.normalizeUsage('anthropic',{usage:{input_tokens:n-200,cache_read_input_tokens:100,cache_creation_input_tokens:100,cache_creation:{ephemeral_5m_input_tokens:100,ephemeral_1h_input_tokens:0},output_tokens:100}},false);
 const short=api.estimateUsage(make(1000),p,'anthropic');
 const long=api.estimateUsage(make(1001),p,'anthropic');
 assert.ok(Math.abs(short.estimatedCost-0.001935)<1e-12);
 assert.ok(Math.abs(long.estimatedCost-0.004833)<1e-12);
 assert.equal(short.complete,true);assert.equal(long.complete,true);
});
test('unknown tier or missing long-context rates makes the estimate incomplete',()=>{
 const usage=api.normalizeUsage('openai',{usage:{input_tokens:101,output_tokens:10,input_tokens_details:{cached_tokens:10,cache_write_tokens:0}}},false);
 const unknown=api.estimateUsage(usage,{...prices,longContextPricing:null},'openai');
 assert.equal(unknown.complete,false);assert.ok(unknown.notes.some(n=>n.includes('Context length')));
 const missing=api.estimateUsage(usage,{...prices,longContextPricing:{mode:'tier',threshold:100,inputPrice:2,outputPrice:4}},'openai');
 assert.equal(missing.complete,false);assert.ok(missing.notes.some(n=>n.includes('Cached input price')));
 const flat=api.estimateUsage(usage,{...prices,longContextPricing:{mode:'none'}},'openai');assert.equal(flat.complete,true);
});
