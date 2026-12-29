import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../lib/native-providers.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exportsObj={};new Function('exports',source)(exportsObj);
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
