export function requestDetails(request:unknown):{prompts:string[];instructions:string|null;files:string[]} {
 const prompts:string[]=[],files:string[]=[];
 if(!request||typeof request!=='object'||Array.isArray(request))return {prompts,instructions:null,files};
 const body=request as Record<string,unknown>;
 if(typeof body.prompt==='string')prompts.push(body.prompt);
 if(typeof body.input==='string')prompts.push(body.input);
 if(Array.isArray(body.input))for(const message of body.input){
  if(!message||typeof message!=='object'||Array.isArray(message))continue;
  const content=(message as Record<string,unknown>).content;
  if(typeof content==='string')prompts.push(content);
  if(Array.isArray(content))for(const part of content){
   if(!part||typeof part!=='object'||Array.isArray(part))continue;
   const p=part as Record<string,unknown>;
   if((p.type==='input_text'||p.type==='text')&&typeof p.text==='string')prompts.push(p.text);
   if(p.type==='input_file'&&typeof p.file_id==='string')files.push(p.file_id);
  }
 }
 return {prompts,instructions:typeof body.instructions==='string'?body.instructions:null,files:[...new Set(files)]};
}
