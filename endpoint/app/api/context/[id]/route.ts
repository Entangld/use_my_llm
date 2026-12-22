import { isAdmin } from '../../../../lib/auth';
import { pool } from '../../../../lib/db';
import { CONTEXT_PROVIDERS, type ContextProvider } from '../../../../lib/context-files';
import { deleteContextFromProvider } from '../../../../lib/context-providers';

export const maxDuration = 120;

type RouteContext = { params: Promise<{ id: string }> };
export async function DELETE(req: Request, { params }: RouteContext) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { id } = await params;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: 'Invalid file ID' }, { status: 400 });
 const client = await pool.connect();
 const locks: string[] = [];
 try {
  for (const provider of CONTEXT_PROVIDERS) {
   const key = `context-upload:${id}:${provider}`;
   const lock = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [key]);
   if (!lock.rows[0].locked) return Response.json({ error: 'A provider upload is in progress. Try again shortly.' }, { status: 409 });
   locks.push(key);
  }
  const files = await client.query('SELECT id FROM uml_context_files WHERE id=$1', [id]);
  if (!files.rowCount) return Response.json({ error: 'File not found' }, { status: 404 });
  const uploads = await client.query('SELECT provider,provider_file_id,expires_at FROM uml_context_provider_files WHERE file_id=$1', [id]);
  for (const upload of uploads.rows) {
   const provider = upload.provider as ContextProvider;
   try {
    if (!upload.expires_at || new Date(upload.expires_at).getTime() > Date.now()) await deleteContextFromProvider(provider, upload.provider_file_id);
    await client.query('DELETE FROM uml_context_provider_files WHERE file_id=$1 AND provider=$2', [id, provider]);
   } catch {
    return Response.json({ error: `Could not delete the ${provider} copy. Check its configuration and try again; the local PDF was retained.` }, { status: 502 });
   }
  }
  await client.query('DELETE FROM uml_context_files WHERE id=$1', [id]);
  return Response.json({ ok: true });
 } finally {
  try { for (const key of locks.reverse()) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [key]); } finally { client.release(); }
 }
}
