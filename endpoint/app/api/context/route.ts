import { randomUUID } from 'node:crypto';
import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { MAX_FILE_SIZE, validFilename } from '../../../lib/context-files';
import { providerAvailability } from '../../../lib/providers';

export async function GET(req: Request) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { rows } = await pool.query(`SELECT f.id, f.filename, f.size_bytes, f.status, f.created_at,
  COALESCE((SELECT json_agg(json_build_object('provider', p.provider, 'fileId', p.provider_file_id, 'expiresAt', p.expires_at, 'uploadedAt', p.uploaded_at)) FROM uml_context_provider_files p WHERE p.file_id=f.id), '[]'::json) AS providers
  FROM uml_context_files f ORDER BY f.created_at DESC`);
 return Response.json({ files: rows, availability: providerAvailability() }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 let body: { filename?: unknown; size?: unknown };
 try { body = await req.json(); } catch { return Response.json({ error: 'Invalid request' }, { status: 400 }); }
 if (!validFilename(body?.filename) || typeof body.size !== 'number' || !Number.isSafeInteger(body.size) || body.size < 5 || body.size > MAX_FILE_SIZE) return Response.json({ error: 'Choose a PDF smaller than 50 MB.' }, { status: 400 });
 const id = randomUUID();
 await pool.query('INSERT INTO uml_context_files(id,filename,size_bytes) VALUES($1,$2,$3)', [id, body.filename, body.size]);
 return Response.json({ id }, { status: 201 });
}
