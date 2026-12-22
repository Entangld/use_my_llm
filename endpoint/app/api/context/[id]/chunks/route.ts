import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { CHUNK_SIZE, validChunk } from '../../../../../lib/context-files';

type RouteContext = { params: Promise<{ id: string }> };
export async function PUT(req: Request, { params }: RouteContext) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { id } = await params;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: 'Invalid file ID' }, { status: 400 });
 if (req.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/octet-stream') return Response.json({ error: 'Expected a binary chunk' }, { status: 415 });
 const rawIndex = new URL(req.url).searchParams.get('index');
 if (rawIndex === null || !/^(?:0|[1-9]\d*)$/.test(rawIndex) || !Number.isSafeInteger(Number(rawIndex))) return Response.json({ error: 'Invalid chunk index' }, { status: 400 });
 const index = Number(rawIndex);
 const contentLength = req.headers.get('content-length');
 if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > CHUNK_SIZE)) return Response.json({ error: 'Chunk exceeds 1 MiB' }, { status: 413 });
 if (!req.body) return Response.json({ error: 'Missing chunk' }, { status: 400 });
 const reader = req.body.getReader();
 const parts: Uint8Array[] = [];
 let length = 0;
 try {
  while (true) {
   const { done, value } = await reader.read();
   if (done) break;
   length += value.byteLength;
   if (length > CHUNK_SIZE) { await reader.cancel(); return Response.json({ error: 'Chunk exceeds 1 MiB' }, { status: 413 }); }
   parts.push(value);
  }
 } catch { return Response.json({ error: 'Could not read chunk' }, { status: 400 }); }
 finally { reader.releaseLock(); }
 const bytes = Buffer.concat(parts, length);
 const client = await pool.connect();
 try {
  await client.query('BEGIN');
  const result = await client.query('SELECT size_bytes,status FROM uml_context_files WHERE id=$1 FOR UPDATE', [id]);
  if (!result.rowCount) { await client.query('ROLLBACK'); return Response.json({ error: 'File not found' }, { status: 404 }); }
  if (result.rows[0].status !== 'uploading') { await client.query('ROLLBACK'); return Response.json({ error: 'Upload is already complete' }, { status: 409 }); }
  if (!validChunk(bytes, index, result.rows[0].size_bytes)) { await client.query('ROLLBACK'); return Response.json({ error: 'Invalid PDF chunk' }, { status: 400 }); }
  const inserted = await client.query('INSERT INTO uml_context_chunks(file_id,chunk_index,data) VALUES($1,$2,$3) ON CONFLICT(file_id,chunk_index) DO UPDATE SET data=EXCLUDED.data WHERE uml_context_chunks.data=EXCLUDED.data RETURNING chunk_index', [id, index, bytes]);
  if (!inserted.rowCount) { await client.query('ROLLBACK'); return Response.json({ error: 'Chunk differs from the one already uploaded' }, { status: 409 }); }
  await client.query('COMMIT');
  return Response.json({ ok: true });
 } catch (error) { await client.query('ROLLBACK'); throw error; }
 finally { client.release(); }
}
