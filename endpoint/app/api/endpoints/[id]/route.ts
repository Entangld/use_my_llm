import { isAdmin } from '../../../../lib/auth';
import { pool } from '../../../../lib/db';
export async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}) {if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {id}=await params;const result=await pool.query('UPDATE uml_endpoints SET revoked=true WHERE id=$1 RETURNING id',[id]);return Response.json({revoked:!!result.rowCount},{status:result.rowCount?200:404})}
