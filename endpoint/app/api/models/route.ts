import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { available, type Provider } from '../../../lib/providers';
import { POST as testModel } from '../test-model/route';
import { generateImage } from '../../../lib/image-generation';
export const maxDuration=60;

const providers=['openai','anthropic','gemini'];
function price(value:unknown):value is number {return typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1000000}
export async function GET(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {rows}=await pool.query('SELECT provider, model, kind, input_price::float8 AS "inputPrice", output_price::float8 AS "outputPrice" FROM uml_models ORDER BY provider,model');
 return Response.json(rows);
}
export async function POST(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Expected a JSON object'},{status:400});
 const {provider,model,inputPrice,outputPrice}=body,kind=body.kind??'text';
 if(!providers.includes(provider)||!['text','image'].includes(kind)||(kind==='image'&&!['openai','gemini'].includes(provider))||typeof model!=='string'||!model.trim()||model.length>200||/[\r\n\0]/.test(model)||!price(inputPrice)||!price(outputPrice))return Response.json({error:'Enter a provider, model identifier and valid non-negative prices.'},{status:400});
 if(!available(provider as Provider))return Response.json({error:'This provider is not configured.'},{status:400});
 const existing=await pool.query('SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2',[provider,model.trim()]);
 if(existing.rowCount)return Response.json({error:'This model has already been added. Edit its pricing below.'},{status:409});
 if(kind==='image') {try{await generateImage(provider,model.trim(),'The milky way as seen from earth')}catch{return Response.json({error:'Image model test failed. Check the provider and model identifier.'},{status:400})}}
 else {const testRequest=new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({provider,model:model.trim(),structuredOutputs:false,webSearch:false,prompt:'Reply with the single word OK.'})});const test=await testModel(testRequest),result=await test.json();if(!test.ok||!result.passed)return Response.json({error:result.error||result.detail||'Model test failed.'},{status:400})}
 const inserted=await pool.query('INSERT INTO uml_models(provider,model,input_price,output_price,kind) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING provider,model,kind,input_price::float8 AS "inputPrice",output_price::float8 AS "outputPrice"',[provider,model.trim(),inputPrice,outputPrice,kind]);
 if(!inserted.rowCount)return Response.json({error:'This model has already been added.'},{status:409});
 return Response.json(inserted.rows[0]);
}
export async function PATCH(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Expected a JSON object'},{status:400});
 const {provider,model,inputPrice,outputPrice}=body;
 if(!providers.includes(provider)||typeof model!=='string'||!price(inputPrice)||!price(outputPrice))return Response.json({error:'Enter valid non-negative prices.'},{status:400});
 const result=await pool.query('UPDATE uml_models SET input_price=$3,output_price=$4 WHERE provider=$1 AND model=$2 RETURNING provider,model,kind,input_price::float8 AS "inputPrice",output_price::float8 AS "outputPrice"',[provider,model,inputPrice,outputPrice]);
 return result.rowCount?Response.json(result.rows[0]):Response.json({error:'Model not found.'},{status:404});
}
export async function DELETE(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 if(!body||typeof body!=='object'||!providers.includes(body.provider)||typeof body.model!=='string')return Response.json({error:'Choose a model to delete.'},{status:400});
 const result=await pool.query(`DELETE FROM uml_models m WHERE m.provider=$1 AND m.model=$2
  AND NOT EXISTS (SELECT 1 FROM uml_settings s WHERE s.guard_provider=m.provider AND s.guard_model=m.model)
  AND NOT EXISTS (SELECT 1 FROM uml_endpoints e WHERE NOT e.revoked AND e.execution_provider=m.provider AND e.execution_model=m.model)
  AND NOT EXISTS (SELECT 1 FROM uml_endpoints e WHERE NOT e.revoked AND e.image_provider=m.provider AND e.image_model=m.model)
  RETURNING m.model`,[body.provider,body.model]);
 if(result.rowCount)return Response.json({deleted:true});
 const exists=await pool.query('SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2',[body.provider,body.model]);
 return exists.rowCount?Response.json({error:'This model is used by the guard or an active endpoint. Change those settings before deleting it.'},{status:409}):Response.json({error:'Model not found.'},{status:404});
}
