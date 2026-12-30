// Parse complete SSE or newline-delimited JSON records across arbitrary byte boundaries.
export async function readEventStream(response:Response, format:'sse'|'ndjson', onEvent:(data:unknown,event?:string)=>Promise<void>|void,signal?:AbortSignal) {
 if(!response.body)throw Error('Provider returned an empty stream');
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',data:string[]=[],event='message';
 const abort=()=>{void reader.cancel(signal?.reason).catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 async function line(value:string) {
  if(format==='ndjson'){if(value.trim())await onEvent(JSON.parse(value));return;}
  if(!value){if(data.length){const text=data.join('\n');data=[];if(text!=='[DONE]')await onEvent(JSON.parse(text),event);}event='message';return;}
  if(value.startsWith('event:'))event=value.slice(6).trim();
  if(value.startsWith('data:'))data.push(value.slice(5).replace(/^ /,''));
 }
 try {
  while(true){const {done,value}=await reader.read();signal?.throwIfAborted();if(done)break;buffer+=decoder.decode(value,{stream:true});let index;while((index=buffer.indexOf('\n'))!==-1){let item=buffer.slice(0,index);buffer=buffer.slice(index+1);if(item.endsWith('\r'))item=item.slice(0,-1);await line(item);}}
  buffer+=decoder.decode();if(buffer)await line(buffer.endsWith('\r')?buffer.slice(0,-1):buffer);if(format==='sse')await line('');
 } finally {signal?.removeEventListener('abort',abort);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
