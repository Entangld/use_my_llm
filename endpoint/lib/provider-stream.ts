import {readEventStream} from './stream-protocol';

export async function readOpenAIStream(response:Response,onText:(text:string)=>Promise<void>|void,onRefusal?:(text:string)=>Promise<void>|void,signal?:AbortSignal) {
 let result:any,finished=false;
 await readEventStream(response,'sse',async(raw:any)=>{
  if(raw.type==='response.output_text.delta'&&typeof raw.delta==='string')await onText(raw.delta);
  if(raw.type==='response.refusal.delta'&&typeof raw.delta==='string')await onRefusal?.(raw.delta);
  if(raw.type==='response.completed'||raw.type==='response.incomplete'){result=raw.response;finished=true;}
  if(raw.type==='error'||raw.type==='response.failed')throw Error('Provider stream failed');
 },signal);
 if(!finished||!result)throw Error('Provider stream interrupted');
 return result;
}

export async function readOllamaStream(response:Response,onText:(text:string)=>Promise<void>|void,signal?:AbortSignal) {
 let text='',result:any,finished=false;
 await readEventStream(response,'ndjson',async(raw:any)=>{
  if(raw.error)throw Error('Provider stream failed');
  if(typeof raw.message?.content==='string'){text+=raw.message.content;await onText(raw.message.content);}
  if(raw.done===true){result=raw;finished=true;}
 },signal);
 if(!finished)throw Error('Provider stream interrupted');
 return {...result,message:{...result.message,content:text}};
}
