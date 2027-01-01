import { isAdmin } from '../../../../lib/auth';
import { pool } from '../../../../lib/db';
import { modelExists } from '../../../../lib/models';
import { checkTerms } from '../../../../lib/terms-review';
export async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}) {if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401}); const {id}=await params;const result=await pool.query('UPDATE uml_endpoints SET revoked=true WHERE id=$1 RETURNING id',[id]);return Response.json({revoked:!!result.rowCount},{status:result.rowCount?200:404})}
export async function PUT(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 const terms=body?.terms;if(typeof terms!=='string'||!terms.trim()||terms.length>20000||terms.includes('\0'))return Response.json({error:'Enter usage terms of at most 20,000 characters'},{status:400});
 const {id}=await params;
 const before=await pool.query('SELECT terms FROM uml_endpoints WHERE id=$1',[id]);
 if(!before.rowCount)return Response.json({error:'Endpoint not found'},{status:404});
 if(before.rows[0].terms!==terms){try {const review=await checkTerms(terms,body.reviewToken);if(review)return Response.json({error:'The guard found ambiguity in these terms.',...review},{status:422});}catch{return Response.json({error:'Could not review the terms with the guard model. Check the guard settings and try again.'},{status:503});}}
 const client=await pool.connect();
 try{await client.query('BEGIN');const existing=await client.query('SELECT terms,terms_version FROM uml_endpoints WHERE id=$1 FOR UPDATE',[id]);if(!existing.rowCount){await client.query('ROLLBACK');return Response.json({error:'Endpoint not found'},{status:404})}let version=existing.rows[0].terms_version;if(existing.rows[0].terms!==terms||!version){const v=await client.query('INSERT INTO uml_terms_versions(terms) VALUES($1) RETURNING version',[terms]);version=v.rows[0].version;await client.query('UPDATE uml_endpoints SET terms=$2,terms_version=$3 WHERE id=$1',[id,terms,version])}await client.query('COMMIT');return Response.json({terms,terms_version:version})}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
export async function PATCH(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 const {id}=await params;
 if(Object.hasOwn(body ?? {},'paused')) {
  if(typeof body.paused!=='boolean'||Object.keys(body).length!==1)return Response.json({error:'Invalid endpoint status.'},{status:400});
  const result=await pool.query('UPDATE uml_endpoints SET paused=$2 WHERE id=$1 AND revoked=false RETURNING paused',[id,body.paused]);
  return result.rowCount?Response.json({paused:result.rows[0].paused}):Response.json({error:'Endpoint not found or its key has been revoked.'},{status:404});
 }
 if(Object.hasOwn(body ?? {},'revokeOnViolation')) {
  if(typeof body.revokeOnViolation!=='boolean'||Object.keys(body).length!==1)return Response.json({error:'Invalid violation action.'},{status:400});
  const result=await pool.query('UPDATE uml_endpoints SET revoke_on_violation=$2 WHERE id=$1 AND revoked=false RETURNING revoke_on_violation',[id,body.revokeOnViolation]);
  return result.rowCount?Response.json({revokeOnViolation:result.rows[0].revoke_on_violation}):Response.json({error:'Endpoint not found or its key has been revoked.'},{status:404});
 }
 const existing=await pool.query('SELECT structured_outputs,web_search,image_provider,image_model,file_access FROM uml_endpoints WHERE id=$1',[id]);
 if(!existing.rowCount)return Response.json({error:'Endpoint not found'},{status:404});
 const current=existing.rows[0];
 if(typeof current.structured_outputs!=='boolean'||typeof current.web_search!=='boolean')return Response.json({error:'This legacy endpoint has no fixed capabilities. Create a new endpoint.'},{status:409});
 const imageEnabled=!!(current.image_provider&&current.image_model);
 if(body?.structuredOutputs!==current.structured_outputs||body?.webSearch!==current.web_search||Boolean(body?.imageProvider)!==imageEnabled||(!imageEnabled&&body?.imageModel!=null))return Response.json({error:'Endpoint capabilities cannot be changed. Create a new endpoint to use different capabilities.'},{status:400});
 const { validateExecution }=await import('../../../../lib/endpoint-execution');
 const execution=validateExecution(body);
 if(!execution)return Response.json({error:'Choose configured models compatible with the endpoint capabilities.'},{status:400});
 if(current.file_access!=='none' && execution.executionProvider==='ollama')return Response.json({error:'This endpoint allows files, which this provider does not support.'},{status:400});
 if(!await modelExists(execution.executionProvider,execution.executionModel))return Response.json({error:'Add and test this execution model before selecting it.'},{status:400});
 if(execution.imageProvider&&execution.imageModel&&!await modelExists(execution.imageProvider,execution.imageModel,'image'))return Response.json({error:'Add and test this image model before selecting it.'},{status:400});
 const result=await pool.query(`UPDATE uml_endpoints SET execution_provider=$2,execution_model=$3,image_provider=$4,image_model=$5
  WHERE id=$1 AND structured_outputs IS NOT DISTINCT FROM $6 AND web_search IS NOT DISTINCT FROM $7
  AND (image_provider IS NOT NULL AND image_model IS NOT NULL)=$8 RETURNING id`,[id,execution.executionProvider,execution.executionModel,execution.imageProvider,execution.imageModel,current.structured_outputs,current.web_search,imageEnabled]);
 return result.rowCount?Response.json(execution):Response.json({error:'Endpoint capabilities changed; refresh and try again.'},{status:409});
}
