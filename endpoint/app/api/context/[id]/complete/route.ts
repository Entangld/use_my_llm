import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { PDFDocument } from 'pdf-lib';
import { CHUNK_SIZE } from '../../../../../lib/context-files';
import { POST as startMap } from '../map/route';

export const maxDuration=300;

type RouteContext = { params: Promise<{ id: string }> };
export async function POST(req: Request, { params }: RouteContext) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { id } = await params;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: 'Invalid file ID' }, { status: 400 });
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  const file = await client.query('SELECT size_bytes,status FROM uml_context_files WHERE id=$1 FOR UPDATE', [id]);
  if (!file.rowCount) { await client.query('ROLLBACK'); return Response.json({ error: 'File not found' }, { status: 404 }); }
  if (file.rows[0].status === 'ready') { await client.query('COMMIT'); return Response.json({ok:true,alreadyCompleted:true}); }
  const chunks = await client.query('SELECT count(*)::integer AS count, COALESCE(sum(octet_length(data)),0)::integer AS bytes FROM uml_context_chunks WHERE file_id=$1', [id]);
  if (chunks.rows[0].count !== Math.ceil(file.rows[0].size_bytes / CHUNK_SIZE) || chunks.rows[0].bytes !== file.rows[0].size_bytes) { await client.query('ROLLBACK'); return Response.json({ error: 'Upload is incomplete' }, { status: 409 }); }
  const pieces = await client.query('SELECT data FROM uml_context_chunks WHERE file_id=$1 ORDER BY chunk_index', [id]);
  const bytes = Buffer.concat(pieces.rows.map(row=>row.data as Buffer));
  let pageCount:number|null=null;
  try { const pdf=await PDFDocument.load(bytes, {updateMetadata:false}); pageCount=pdf.getPageCount() || null; } catch { /* Encrypted or invalid PDFs cannot be counted. */ }
  const settings=await client.query('SELECT provider,model,use_override,threshold_percent,detailed FROM uml_context_auto_map WHERE id=1 FOR SHARE');
  const selected=settings.rows[0];
  await client.query("UPDATE uml_context_files SET status='ready',page_count=$2 WHERE id=$1", [id,pageCount]);
  if(selected?.use_override)await client.query('INSERT INTO uml_context_file_models(file_id,provider,model,threshold_percent) VALUES($1,$2,$3,$4) ON CONFLICT(file_id) DO NOTHING',[id,selected.provider,selected.model,selected.threshold_percent]);
  await client.query('COMMIT');
  let autoMap:{provider:string;model:string}|null=null;let mapWarning:string|null=null;
  try {
   if(selected) {
    if(!pageCount) mapWarning='Automatic file map could not start because the PDF page count is unavailable.';
    else {
     const response=await startMap(new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({provider:selected.provider,model:selected.model,detailed:selected.detailed===true})}),{params:Promise.resolve({id})});
     if(response.ok)autoMap={provider:selected.provider,model:selected.model};
     else {const data=await response.json().catch(()=>({}));mapWarning='Automatic file map could not start: '+(typeof data.error==='string'?data.error:'try again from the file settings.');}
    }
   }
  } catch {mapWarning='Automatic file map could not start. Try again from the file settings.';}
  return Response.json({ ok: true,autoMap,mapWarning });
 } catch (error) { await client.query('ROLLBACK'); throw error; }
 finally { client.release(); }
}
