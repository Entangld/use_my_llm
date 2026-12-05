import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { getSettings } from '../../../lib/settings';
import { digest, key, newId, validDomain } from '../../../lib/common';
export async function GET(req:Request){if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {rows}=await pool.query('SELECT id,domain,revoked,created_at FROM uml_endpoints ORDER BY created_at DESC');return Response.json(rows)}
export async function POST(req:Request){
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 if (!(await getSettings()).terms.trim()) return Response.json({error:'Configure usage terms before creating an endpoint'},{status:400});
 const body=await req.json();const domain=typeof body.domain==='string'?body.domain.trim().toLowerCase().replace(/\.$/,''):'';
 if(!validDomain(domain))return Response.json({error:'Enter a hostname such as example.com or localhost'},{status:400});
 const id=newId(domain), apiKey=key(); await pool.query('INSERT INTO uml_endpoints(id,domain,key_hash) VALUES($1,$2,$3)',[id,domain,digest(apiKey)]);
 return Response.json({id,domain,apiKey,basePath:'/e/'+id+'/v1'});
}
