import { isAdmin } from '../../../../../../lib/auth';
import { pool } from '../../../../../../lib/db';
import { CONTEXT_PROVIDERS, type ContextProvider } from '../../../../../../lib/context-files';
import { available } from '../../../../../../lib/providers';
import { contextFileExists, uploadContextToProvider } from '../../../../../../lib/context-providers';

export const maxDuration = 300;
type RouteContext = { params: Promise<{ id: string; provider: string }> };
export async function POST(req: Request, { params }: RouteContext) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { id, provider } = await params;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !CONTEXT_PROVIDERS.includes(provider as ContextProvider)) return Response.json({ error: 'Invalid file or provider' }, { status: 400 });
 const target = provider as ContextProvider;
 if (!available(target)) return Response.json({ error: 'Provider is not configured' }, { status: 400 });
 const client = await pool.connect();
 let locked = false;
 try {
  const result = await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [`context-upload:${id}:${provider}`]);
  if (!result.rows[0].locked) return Response.json({ error: 'An upload for this provider is already in progress' }, { status: 409 });
  locked = true;
  const file = await client.query("SELECT filename,size_bytes FROM uml_context_files WHERE id=$1 AND status='ready'", [id]);
  if (!file.rowCount) return Response.json({ error: 'File not found or upload incomplete' }, { status: 404 });
  const existing = await client.query('SELECT provider_file_id,uri,expires_at FROM uml_context_provider_files WHERE file_id=$1 AND provider=$2', [id, provider]);
  if (existing.rowCount && (!existing.rows[0].expires_at || new Date(existing.rows[0].expires_at).getTime() > Date.now() + 60_000) && await contextFileExists(target, existing.rows[0].provider_file_id)) return Response.json({ ok: true, fileId: existing.rows[0].provider_file_id });
  const chunks = await client.query('SELECT data FROM uml_context_chunks WHERE file_id=$1 ORDER BY chunk_index', [id]);
  const bytes = Buffer.concat(chunks.rows.map(row => row.data as Buffer));
  if (bytes.length !== file.rows[0].size_bytes || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('Stored file is incomplete');
  const uploaded = await uploadContextToProvider(target, file.rows[0].filename, bytes);
  await client.query(`INSERT INTO uml_context_provider_files(file_id,provider,provider_file_id,uri,expires_at) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(file_id,provider) DO UPDATE SET provider_file_id=EXCLUDED.provider_file_id, uri=EXCLUDED.uri, expires_at=EXCLUDED.expires_at, uploaded_at=now()`, [id, provider, uploaded.fileId, uploaded.uri, uploaded.expiresAt]);
  return Response.json({ ok: true, fileId: uploaded.fileId });
 } catch (error) {
  const message = error instanceof Error && /^(?:OpenAI|Anthropic|Gemini) upload (?:could not start|failed) \(HTTP \d+\)$/.test(error.message) ? error.message : 'Could not upload this file to the provider. Try again.';
  return Response.json({ error: message }, { status: 502 });
 } finally {
  try { if (locked) await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [`context-upload:${id}:${provider}`]); } finally { client.release(); }
 }
}
