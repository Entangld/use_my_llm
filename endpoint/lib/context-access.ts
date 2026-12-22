import { pool } from './db';
import { contextFileExists, uploadContextToProvider } from './context-providers';
import type { ContextProvider } from './context-files';

export type InputPart = {type:'input_text';text:string}|{type:'input_file';file_id:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseFileInput(input:unknown): InputPart[] | null {
 if(typeof input==='string')return [{type:'input_text',text:input}];
 if(!Array.isArray(input) || input.length!==1 || !input[0] || input[0].role!=='user' || !Array.isArray(input[0].content) || Object.keys(input[0]).some(k=>!['role','content','type'].includes(k)) || (input[0].type!==undefined&&input[0].type!=='message'))return null;
 const parts=input[0].content;
 if(!parts.length || parts.length>100)return null;
 for(const p of parts){if(!p || typeof p!=='object' || Array.isArray(p))return null;if(p.type==='input_text'){if(typeof p.text!=='string'||Object.keys(p).some(k=>!['type','text'].includes(k)))return null;}else if(p.type==='input_file'){if(typeof p.file_id!=='string'||!uuid.test(p.file_id)||Object.keys(p).some(k=>!['type','file_id'].includes(k)))return null;}else return null;}
 return parts as InputPart[];
}
export async function accessibleFiles(endpointId:string, access:string, ids?:string[]) {
 if(access==='none')return [];
 const {rows}=await pool.query(`SELECT f.id,f.filename,f.size_bytes,f.created_at FROM uml_context_files f WHERE f.status='ready' AND ($2='all' OR EXISTS(SELECT 1 FROM uml_endpoint_context_files ef WHERE ef.endpoint_id=$1 AND ef.file_id=f.id)) AND ($3::uuid[] IS NULL OR f.id=ANY($3::uuid[])) ORDER BY f.created_at DESC,f.id`,[endpointId,access,ids??null]);
 return rows;
}
export async function readyFiles(ids:string[]) {
 const {rows}=await pool.query("SELECT id,size_bytes FROM uml_context_files WHERE status='ready' AND id=ANY($1::uuid[])",[ids]);
 return rows;
}
export async function providerFile(id:string, provider:ContextProvider) {
 const client=await pool.connect();let locked=false;
 try {
  await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))',[`context-upload:${id}:${provider}`]);locked=true;
  const file=await client.query("SELECT filename,size_bytes FROM uml_context_files WHERE id=$1 AND status='ready'",[id]);
  if(!file.rowCount)throw Error('File no longer available');
  const existing=await client.query('SELECT provider_file_id,uri,expires_at FROM uml_context_provider_files WHERE file_id=$1 AND provider=$2',[id,provider]);
  const ref=existing.rows[0];
  if(ref && (!ref.expires_at || new Date(ref.expires_at).getTime()>Date.now()+60000) && await contextFileExists(provider,ref.provider_file_id))return {fileId:ref.provider_file_id as string,uri:ref.uri as string|null};
  const chunks=await client.query('SELECT data FROM uml_context_chunks WHERE file_id=$1 ORDER BY chunk_index',[id]);
  const bytes=Buffer.concat(chunks.rows.map(row=>row.data as Buffer));
  if(bytes.length!==file.rows[0].size_bytes||bytes.subarray(0,5).toString('ascii')!=='%PDF-')throw Error('Stored file incomplete');
  const uploaded=await uploadContextToProvider(provider,file.rows[0].filename,bytes);
  await client.query(`INSERT INTO uml_context_provider_files(file_id,provider,provider_file_id,uri,expires_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(file_id,provider) DO UPDATE SET provider_file_id=EXCLUDED.provider_file_id,uri=EXCLUDED.uri,expires_at=EXCLUDED.expires_at,uploaded_at=now()`,[id,provider,uploaded.fileId,uploaded.uri,uploaded.expiresAt]);
  return {fileId:uploaded.fileId,uri:uploaded.uri};
 } finally {try {if(locked)await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))',[`context-upload:${id}:${provider}`]);}finally{client.release();}}
}
