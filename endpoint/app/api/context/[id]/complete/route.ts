import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { CHUNK_SIZE } from '../../../../../lib/context-files';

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
  const chunks = await client.query('SELECT count(*)::integer AS count, COALESCE(sum(octet_length(data)),0)::integer AS bytes FROM uml_context_chunks WHERE file_id=$1', [id]);
  if (chunks.rows[0].count !== Math.ceil(file.rows[0].size_bytes / CHUNK_SIZE) || chunks.rows[0].bytes !== file.rows[0].size_bytes) { await client.query('ROLLBACK'); return Response.json({ error: 'Upload is incomplete' }, { status: 409 }); }
  await client.query("UPDATE uml_context_files SET status='ready' WHERE id=$1", [id]);
  await client.query('COMMIT');
  return Response.json({ ok: true });
 } catch (error) { await client.query('ROLLBACK'); throw error; }
 finally { client.release(); }
}
