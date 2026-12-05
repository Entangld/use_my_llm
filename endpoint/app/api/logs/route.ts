import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
export async function GET(req:Request){if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});const {rows}=await pool.query('SELECT * FROM uml_logs ORDER BY created_at DESC LIMIT 500');return Response.json(rows)}
