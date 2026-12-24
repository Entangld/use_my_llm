export class ImageProviderError extends Error {}

const networkReasons:Record<string,string>={
 UND_ERR_CONNECT_TIMEOUT:'connection timed out', UND_ERR_HEADERS_TIMEOUT:'timed out waiting for response headers', UND_ERR_BODY_TIMEOUT:'timed out reading the response',
 ETIMEDOUT:'connection timed out', ECONNRESET:'connection was reset', UND_ERR_SOCKET:'connection was closed unexpectedly',
 ECONNREFUSED:'connection was refused', ENOTFOUND:'DNS lookup failed', EAI_AGAIN:'DNS lookup temporarily failed',
 CERT_HAS_EXPIRED:'TLS certificate has expired', DEPTH_ZERO_SELF_SIGNED_CERT:'TLS certificate is self-signed',
 SELF_SIGNED_CERT_IN_CHAIN:'TLS certificate chain is not trusted', UNABLE_TO_VERIFY_LEAF_SIGNATURE:'TLS certificate could not be verified',
 UNABLE_TO_GET_ISSUER_CERT_LOCALLY:'TLS certificate issuer is not trusted', ERR_TLS_CERT_ALTNAME_INVALID:'TLS certificate hostname does not match',
};

function diagnosticMessage(value:unknown) {
 if(typeof value!=='string')return undefined;
 let message=value;
 for(const key of ['OPENAI_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY']){
  const secret=process.env[key];if(secret)message=message.replaceAll(secret,'[redacted]');
 }
 return message.replace(/https?:\/\/[^\s"'<>]+/gi,'[URL redacted]')
  .replace(/Bearer\s+[^\s"']+/gi,'Bearer [redacted]')
  .replace(/sk-[a-zA-Z0-9_-]+/g,'[redacted]').slice(0,500);
}

export function imageFailureDetails(error:unknown) {
 const codes=new Set<string>(),seen=new Set<unknown>();
 const causes:{type:string;code?:string;message?:string;stack?:string}[]=[];
 function visit(value:unknown,depth:number) {
  if(depth>8||seen.has(value))return;
  seen.add(value);
  if(!value||typeof value!=='object'){
   causes.push({type:typeof value,message:diagnosticMessage(value)});return;
  }
  const item=value as {name?:unknown;code?:unknown;message?:unknown;stack?:unknown;cause?:unknown;errors?:unknown};
  const type=typeof item.name==='string'&&/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(item.name)?item.name:'UnknownError';
  const code=typeof item.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(item.code)?item.code:undefined;
  if(code)codes.add(code);
  causes.push({type,...(code?{code}:{}),message:type==='SyntaxError'?'Response parsing failed':diagnosticMessage(item.message),...(typeof item.stack==='string'?{stack:item.stack.split('\n').slice(1,13).map(line=>diagnosticMessage(line)).join('\n')}: {})});
  if(item.cause!==undefined)visit(item.cause,depth+1);
  if(Array.isArray(item.errors))for(const nested of item.errors.slice(0,8))visit(nested,depth+1);
 }
 visit(error,0);
 return {type:causes[0]?.type??'UnknownError',codes:[...codes],causes};
}

export function imageFailureReason(error:unknown) {
 if(error instanceof ImageProviderError)return error.message;
 if(error && typeof error==='object' && 'name' in error && error.name==='TimeoutError')return 'Image provider timed out';
 const details=imageFailureDetails(error);
 const networkCodes=details.codes.filter(code=>Object.hasOwn(networkReasons,code));
 if(networkCodes.length)return 'Image provider '+networkCodes.map(code=>`${networkReasons[code]} (${code})`).join('; ');
 if(details.type==='AbortError')return 'Image provider request was aborted';
 if(details.type==='TypeError' && details.causes[0]?.message==='fetch failed')return 'Image provider network request failed (no network error code available)';
 return 'Image generation failed due to an internal error';
}

// Used by the model-test preview to select an image MIME type.
export function imageMime(image:string) {
 const bytes=Buffer.from(image.slice(0,16),'base64');
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';
 return null;
}
export async function generateImage(provider:'openai'|'gemini',model:string,prompt:string,onUsage?:(raw:unknown)=>Promise<void>) {
 const openai=provider==='openai';
 const response=await fetch(openai?'https://api.openai.com/v1/images/generations':`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
  method:'POST',headers:openai?{'Content-Type':'application/json',Authorization:'Bearer '+process.env.OPENAI_API_KEY}:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY||''},
  body:JSON.stringify(openai?{model,prompt,n:1}:{contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE']}}),signal:AbortSignal.timeout(300000),redirect:'error'
 });
 if(!response.ok){
  const detail=response.status===429?' (rate limit or quota exceeded)':response.status===401||response.status===403?' (authentication or access denied)':response.status>=500?' (upstream provider error)':'';
  throw new ImageProviderError(`Image provider returned HTTP ${response.status}${detail}`);
 }
 let data;try{data=await response.json()}catch(error){if(error instanceof SyntaxError)throw new ImageProviderError('Image provider returned invalid JSON');throw error}
 if(onUsage)await onUsage(data);
 if(!data||typeof data!=='object')throw new ImageProviderError('Image provider returned an invalid response');
 const parts=data.candidates?.[0]?.content?.parts;
 const image=openai?data.data?.[0]?.b64_json:Array.isArray(parts)?parts.find((part:{inlineData?:{mimeType?:unknown}}|null)=>typeof part?.inlineData?.mimeType==='string'&&part.inlineData.mimeType.startsWith('image/'))?.inlineData?.data:undefined;
 if(typeof image!=='string'||!image.length)throw new ImageProviderError('Image provider returned no image');
 return image;
}
