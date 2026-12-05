import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
export async function GET(req: Request) {
  if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { rows } = await pool.query('SELECT version, terms, created_at FROM uml_terms_versions ORDER BY version DESC');
  return Response.json(rows);
}
