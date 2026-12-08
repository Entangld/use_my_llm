import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { validateExecution } from '../../../lib/endpoint-execution';
import { digest, key, newId, validDomain } from '../../../lib/common';
export async function GET(req:Request){if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {rows}=await pool.query('SELECT id,domain,revoked,created_at,terms,terms_version,execution_provider,execution_model,structured_outputs,web_search FROM uml_endpoints ORDER BY created_at DESC');return Response.json(rows)}
export async function POST(req:Request){
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body; try {body=await req.json()} catch {return Response.json({error:'Expected a JSON object'},{status:400})}
 const domain=typeof body?.domain==='string'?body.domain.trim().toLowerCase().replace(/\.$/,''):'';
 const terms=body?.terms, execution=validateExecution(body);
 if(!validDomain(domain))return Response.json({error:'Enter a hostname such as example.com or localhost'},{status:400});
 if(typeof terms!=='string'||!terms.trim()||terms.length>20000||terms.includes('\0'))return Response.json({error:'Enter usage terms of at most 20,000 characters'},{status:400});
 if(!execution)return Response.json({error:'Choose a configured execution provider, model and compatible capabilities'},{status:400});
 const id=newId(domain), apiKey=key(), client=await pool.connect();
 try {await client.query('BEGIN');const version=await client.query('INSERT INTO uml_terms_versions(terms) VALUES ($1) RETURNING version',[terms]);await client.query('INSERT INTO uml_endpoints(id,domain,key_hash,terms,terms_version,execution_provider,execution_model,structured_outputs,web_search) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,domain,digest(apiKey),terms,version.rows[0].version,execution.executionProvider,execution.executionModel,execution.structuredOutputs,execution.webSearch]);await client.query('COMMIT')} catch(e){await client.query('ROLLBACK');throw e} finally {client.release()}
 return Response.json({id,domain,apiKey,basePath:'/e/'+id+'/v1'});
}
