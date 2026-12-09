export function imageMime(image:string) {
 const bytes=Buffer.from(image,'base64');
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';
 return null;
}
export async function generateImage(provider:'openai'|'gemini',model:string,prompt:string) {
 const openai=provider==='openai';
 const response=await fetch(openai?'https://api.openai.com/v1/images/generations':`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
  method:'POST',headers:openai?{'Content-Type':'application/json',Authorization:'Bearer '+process.env.OPENAI_API_KEY}:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY||''},
  body:JSON.stringify(openai?{model,prompt,n:1}:{contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE']}}),signal:AbortSignal.timeout(50000),redirect:'error'
 });
 if(!response.ok)throw new Error(`Image provider returned HTTP ${response.status}`);
 const data=await response.json();
 const image=openai?data.data?.[0]?.b64_json:data.candidates?.[0]?.content?.parts?.find((part:{inlineData?:{mimeType?:string}})=>part.inlineData?.mimeType?.startsWith('image/'))?.inlineData?.data;
 if(typeof image!=='string'||!image.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(image))throw new Error('Provider returned no image');
 if(!imageMime(image))throw new Error('Provider returned invalid image data');
 return image;
}
