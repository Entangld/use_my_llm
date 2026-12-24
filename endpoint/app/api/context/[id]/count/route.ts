import { PDFDocument } from 'pdf-lib';
import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { available, type Provider } from '../../../../../lib/providers';

export const maxDuration=300;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 let body:{provider?:string;model?:string};try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 const {provider,model}=body;
 if(!provider||!model||!['openai','anthropic','gemini'].includes(provider)||!available(provider as Provider))return Response.json({error:'Provider unavailable'},{status:400});
 const found=await pool.query(`SELECT f.size_bytes,f.page_count,p.provider_file_id,p.uri,p.expires_at FROM uml_context_files f JOIN uml_models m ON m.provider=$2 AND m.model=$3 AND m.kind='text' LEFT JOIN uml_context_provider_files p ON p.file_id=f.id AND p.provider=$2 WHERE f.id=$1 AND f.status='ready'`,[id,provider,model]);
 if(!found.rowCount)return Response.json({error:'File or model not found'},{status:404});
 const file=found.rows[0];
 try {
  if(file.page_count==null) {
   const chunks=await pool.query('SELECT data FROM uml_context_chunks WHERE file_id=$1 ORDER BY chunk_index',[id]);
   const bytes=Buffer.concat(chunks.rows.map(row=>row.data as Buffer));
   try { const pdf=await PDFDocument.load(bytes,{updateMetadata:false}); const pages=pdf.getPageCount(); if(pages>0)await pool.query('UPDATE uml_context_files SET page_count=$2 WHERE id=$1',[id,pages]); } catch { /* PDF page count is unavailable. */ }
  }
  if(provider!=='anthropic'&&(!file.provider_file_id||(file.expires_at&&new Date(file.expires_at).getTime()<=Date.now())))throw Error('Upload the file to this provider first.');
  let url:string,headers:Record<string,string>,payload:unknown;
  if(provider==='openai') {
   url='https://api.openai.com/v1/responses/input_tokens';headers={Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'};
   payload={model,input:[{role:'user',content:[{type:'input_file',file_id:file.provider_file_id}]}]};
  } else if(provider==='anthropic') {
   const chunks=await pool.query('SELECT data FROM uml_context_chunks WHERE file_id=$1 ORDER BY chunk_index',[id]);
   const bytes=Buffer.concat(chunks.rows.map(row=>row.data as Buffer));
   if(bytes.length!==file.size_bytes)throw Error('Stored PDF is incomplete.');
   url='https://api.anthropic.com/v1/messages/count_tokens';headers={'x-api-key':process.env.ANTHROPIC_API_KEY!,'anthropic-version':'2023-06-01','Content-Type':'application/json'};
   payload={model,messages:[{role:'user',content:[{type:'document',source:{type:'base64',media_type:'application/pdf',data:bytes.toString('base64')}}]}]};
  } else {
   if(!file.uri)throw Error('Upload the file to Gemini first.');
   url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`;headers={'x-goog-api-key':process.env.GEMINI_API_KEY!,'Content-Type':'application/json'};
   payload={contents:[{role:'user',parts:[{file_data:{mime_type:'application/pdf',file_uri:file.uri}}]}]};
  }
  const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(120000),redirect:'error'});
  if(!response.ok)throw Error(`Provider could not count this PDF (HTTP ${response.status}).`);
  const data=await response.json();const count=provider==='gemini'?data.totalTokens:data.input_tokens;
  if(!Number.isSafeInteger(count)||count<0)throw Error('Provider did not return a token count.');
  await pool.query(`INSERT INTO uml_context_provider_counts(file_id,provider,count_model,input_tokens,error) VALUES($1,$2,$3,$4,NULL) ON CONFLICT(file_id,provider) DO UPDATE SET count_model=EXCLUDED.count_model,input_tokens=EXCLUDED.input_tokens,error=NULL,counted_at=now()`,[id,provider,model,count]);
  return Response.json({inputTokens:count});
 } catch(error) {
  const message=error instanceof Error && /^(Upload the file|Stored PDF|Provider could not|Provider did not)/.test(error.message)?error.message:'Token count unavailable. Try again.';
  await pool.query(`INSERT INTO uml_context_provider_counts(file_id,provider,count_model,input_tokens,error) VALUES($1,$2,$3,NULL,$4) ON CONFLICT(file_id,provider) DO UPDATE SET count_model=EXCLUDED.count_model,input_tokens=NULL,error=EXCLUDED.error,counted_at=now()`,[id,provider,model,message]);
  return Response.json({error:message},{status:502});
 }
}
