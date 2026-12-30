import assert from 'node:assert/strict';
import {test} from 'node:test';
import {protocol,providerStream} from './load-stream.mjs';
function chunks(bytes){let index=0;return new Response(new ReadableStream({pull(controller){if(index===bytes.length)controller.close();else controller.enqueue(bytes.slice(index,++index));}}));}
test('parses SSE across byte and UTF-8 boundaries, including event names',async()=>{
 const body=new TextEncoder().encode('event: delta\r\ndata: {"text":"café"}\r\n\r\nevent: completed\ndata: {"ok":true}\n\n');const events=[];
 await protocol.readEventStream(chunks(body),'sse',(data,event)=>events.push({event,data}));
 assert.deepEqual(events,[{event:'delta',data:{text:'café'}},{event:'completed',data:{ok:true}}]);
});
test('streams Ollama NDJSON and retains final usage',async()=>{
 const body=new TextEncoder().encode('{"message":{"content":"hello "},"done":false}\n{"message":{"content":"world"},"done":true,"prompt_eval_count":5,"eval_count":2}\n');let text='';
 const result=await providerStream.readOllamaStream(chunks(body),delta=>{text+=delta});assert.equal(text,'hello world');assert.equal(result.message.content,text);assert.equal(result.eval_count,2);
});
test('rejects an incomplete OpenAI stream',async()=>{
 await assert.rejects(providerStream.readOpenAIStream(new Response('data: {"type":"response.output_text.delta","delta":"hello"}\n\n'),()=>{}),/interrupted/);
});
