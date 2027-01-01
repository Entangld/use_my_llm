import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { validateExecution } from '../../../lib/endpoint-execution';
import { digest, key, newId, validDomain, normalizeDomain, domainVariants } from '../../../lib/common';
import { modelExists } from '../../../lib/models';
import { checkTerms } from '../../../lib/terms-review';
export async function GET(req:Request){if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {rows}=await pool.query('SELECT id,domain,revoked,paused,revoke_on_violation,created_at,terms,terms_version,execution_provider,execution_model,structured_outputs,web_search,image_provider,image_model,file_access FROM uml_endpoints ORDER BY created_at DESC');return Response.json(rows)}
export async function POST(req:Request){
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body; try {body=await req.json()} catch {return Response.json({error:'Expected a JSON object'},{status:400})}
 const domain=typeof body?.domain==='string'?normalizeDomain(body.domain):'';
 const terms=body?.terms, execution=validateExecution(body);
 if(body?.revokeOnViolation!==undefined && typeof body.revokeOnViolation!=='boolean')return Response.json({error:'Invalid violation action.'},{status:400});
 if(!validDomain(domain))return Response.json({error:'Enter a hostname such as example.com or localhost'},{status:400});
 if(typeof terms!=='string'||!terms.trim()||terms.length>20000||terms.includes('\0'))return Response.json({error:'Enter usage terms of at most 20,000 characters'},{status:400});
 if(!execution)return Response.json({error:'Choose a configured execution provider, model and compatible capabilities'},{status:400});
 if(!await modelExists(execution.executionProvider,execution.executionModel))return Response.json({error:'Add and test this execution model before selecting it.'},{status:400});
 if(execution.imageProvider&&execution.imageModel&&!await modelExists(execution.imageProvider,execution.imageModel,'image'))return Response.json({error:'Add and test this image model before selecting it.'},{status:400});
 const fileAccess=body?.fileAccess ?? 'none';
 const fileIds=body?.fileIds ?? [];
 if(!['none','all','selected'].includes(fileAccess) || !Array.isArray(fileIds) || fileIds.length>100 || fileIds.some((id:unknown)=>typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) || new Set(fileIds).size!==fileIds.length || (fileAccess==='selected' && !fileIds.length) || (fileAccess!=='selected' && fileIds.length)) return Response.json({error:'Choose valid context files for this endpoint.'},{status:400});
 if(fileAccess!=='none' && execution.executionProvider==='ollama')return Response.json({error:'File inputs are not supported by this provider.'},{status:400});
 try {const review=await checkTerms(terms,body.reviewToken);if(review)return Response.json({error:'The guard found ambiguity in these terms.',...review},{status:422});} catch {return Response.json({error:'Could not review the terms with the guard model. Check the guard settings and try again.'},{status:503});}
 const id=newId(domain), apiKey=key(), client=await pool.connect();
 try {
  await client.query('BEGIN');
  const domains=domainVariants(domain).sort();
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[domains.join('|')]);
  const existing=await client.query('SELECT id FROM uml_endpoints WHERE domain = ANY($1::text[]) AND revoked=false',[domains]);
  const existingIds=existing.rows.map(row=>row.id as string).sort();
  const confirmed=Array.isArray(body.confirmRevokeIds) && body.confirmRevokeIds.every((value:unknown)=>typeof value==='string') ? [...body.confirmRevokeIds].sort() : [];
  if(existingIds.length && (existingIds.length!==confirmed.length || existingIds.some((value,index)=>value!==confirmed[index]))) {
   await client.query('ROLLBACK');
   return Response.json({error:'Creating an endpoint for this domain will revoke the current key.',confirmRevokeIds:existingIds},{status:409});
  }
  if(fileAccess==='selected'){const files=await client.query("SELECT id FROM uml_context_files WHERE id=ANY($1::uuid[]) AND status='ready' FOR SHARE",[fileIds]);if(files.rowCount!==fileIds.length){await client.query('ROLLBACK');return Response.json({error:'One or more selected files are unavailable.'},{status:400});}}
  await client.query('UPDATE uml_endpoints SET revoked=true WHERE domain = ANY($1::text[]) AND revoked=false',[domains]);
  const version=await client.query('INSERT INTO uml_terms_versions(terms) VALUES ($1) RETURNING version',[terms]);
  await client.query('INSERT INTO uml_endpoints(id,domain,key_hash,terms,terms_version,execution_provider,execution_model,structured_outputs,web_search,image_provider,image_model,file_access,revoke_on_violation) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[id,domain,digest(apiKey),terms,version.rows[0].version,execution.executionProvider,execution.executionModel,execution.structuredOutputs,execution.webSearch,execution.imageProvider,execution.imageModel,fileAccess,body.revokeOnViolation===true]);
  if(fileAccess==='selected')await client.query('INSERT INTO uml_endpoint_context_files(endpoint_id,file_id) SELECT $1,unnest($2::uuid[])',[id,fileIds]);
  await client.query('COMMIT');
 } catch(e){await client.query('ROLLBACK');throw e} finally {client.release()}
 return Response.json({id,domain,apiKey,basePath:'/e/'+id+'/v1'});
}
