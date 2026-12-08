import { isAdmin } from '../../../../lib/auth';
import { pool } from '../../../../lib/db';
export async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}) {if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {id}=await params;const result=await pool.query('UPDATE uml_endpoints SET revoked=true WHERE id=$1 RETURNING id',[id]);return Response.json({revoked:!!result.rowCount},{status:result.rowCount?200:404})}
export async function PUT(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 const terms=body?.terms;if(typeof terms!=='string'||!terms.trim()||terms.length>20000||terms.includes('\0'))return Response.json({error:'Enter usage terms of at most 20,000 characters'},{status:400});
 const {id}=await params,client=await pool.connect();
 try{await client.query('BEGIN');const existing=await client.query('SELECT terms,terms_version FROM uml_endpoints WHERE id=$1 FOR UPDATE',[id]);if(!existing.rowCount){await client.query('ROLLBACK');return Response.json({error:'Endpoint not found'},{status:404})}let version=existing.rows[0].terms_version;if(existing.rows[0].terms!==terms||!version){const v=await client.query('INSERT INTO uml_terms_versions(terms) VALUES($1) RETURNING version',[terms]);version=v.rows[0].version;await client.query('UPDATE uml_endpoints SET terms=$2,terms_version=$3 WHERE id=$1',[id,terms,version])}await client.query('COMMIT');return Response.json({terms,terms_version:version})}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
