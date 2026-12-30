import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {protocol} from './load-stream.mjs';
const source=ts.transpileModule(readFileSync(new URL('../lib/native-providers.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exportsObj={};new Function('exports','require',source)(exportsObj,()=>protocol);
const sse=events=>new Response(events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join(''),{headers:{'Content-Type':'text/event-stream'}});
test('streams text and final usage from Anthropic and Gemini',async()=>{
 const original=globalThis.fetch;
 try {
  globalThis.fetch=async url=>url.includes('anthropic')?sse([{type:'message_start',message:{usage:{input_tokens:10}}},{type:'content_block_start',index:0,content_block:{type:'text',text:''}},{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Hello'}},{type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:2}},{type:'message_stop'}]):sse([{candidates:[{content:{parts:[{text:'Hi'}]}}]},{candidates:[{finishReason:'STOP',content:{parts:[{text:' there'}]}}],usageMetadata:{promptTokenCount:5,candidatesTokenCount:2,totalTokenCount:7}}]);
  for(const [provider,expected] of [['anthropic','Hello'],['gemini','Hi there']]) {let text='',usage;const result=await exportsObj.nativeGenerate({provider,model:'test',input:'hi',timeout:1000,onText:chunk=>{text+=chunk},onUsage:async raw=>{usage=raw}});assert.equal(text,expected);assert.equal(result.text,expected);assert.ok(usage);}
 } finally {globalThis.fetch=original;}
});
test('PDF file references use each native provider format',async()=>{
 const original=globalThis.fetch;const seen=[];
 try {
  globalThis.fetch=async(url,options)=>{seen.push({url,headers:options.headers,body:JSON.parse(options.body)});return Response.json(url.includes('anthropic')?{content:[{type:'text',text:'ok'}],stop_reason:'end_turn'}:{candidates:[{finishReason:'STOP',content:{parts:[{text:'ok'}]}}]});};
  const fileParts=[{text:'Summarize'},{fileId:'file_123',uri:'https://generativelanguage.googleapis.com/v1beta/files/123'}];
  await exportsObj.nativeGenerate({provider:'anthropic',model:'test',input:'Summarize',fileParts,timeout:1000});
  await exportsObj.nativeGenerate({provider:'gemini',model:'test',input:'Summarize',fileParts,timeout:1000});
  assert.equal(seen[0].headers['anthropic-beta'],'files-api-2025-04-14');
  assert.deepEqual(seen[0].body.messages[0].content[1],{type:'document',source:{type:'file',file_id:'file_123'}});
  assert.deepEqual(seen[1].body.contents[0].parts[1],{fileData:{mimeType:'application/pdf',fileUri:fileParts[1].uri}});
 } finally {globalThis.fetch=original;}
});

test('Anthropic marks only requested document blocks for caching',async()=>{
 const original=globalThis.fetch;let body;
 try {globalThis.fetch=async(_url,options)=>{body=JSON.parse(options.body);return Response.json({content:[{type:'text',text:'ok'}],stop_reason:'end_turn'})};
  await exportsObj.nativeGenerate({provider:'anthropic',model:'test',input:'next page',fileParts:[{fileId:'file_123',uri:null,cache:true},{text:'next page'}],timeout:1000});
  assert.deepEqual(body.messages[0].content,[{type:'document',source:{type:'file',file_id:'file_123'},cache_control:{type:'ephemeral'}},{type:'text',text:'next page'}]);
 } finally {globalThis.fetch=original;}
});
