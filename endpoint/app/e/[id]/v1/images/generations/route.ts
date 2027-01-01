import { authorize, cors, originAllowed } from '../../../../../../lib/common';
import { pool } from '../../../../../../lib/db';
import { getSettings } from '../../../../../../lib/settings';
import { available } from '../../../../../../lib/providers';
import { createLog, updateLog, finishLog, applyViolation, screen } from '../../../../../../lib/screening';
import { generateImage, imageFailureReason, imageFailureDetails } from '../../../../../../lib/image-generation';
import { withTrackedUsage } from '../../../../../../lib/cost-tracking';

type Context={params:Promise<{id:string}>};
export const maxDuration=300;
const fail=(message:string,status:number,headers:HeadersInit={})=>Response.json({error:{message,type:status===401?'authentication_error':'invalid_request_error'}},{status,headers});
export async function OPTIONS(req:Request,{params}:Context) {
 const {id}=await params,origin=req.headers.get('origin');
 const {rows}=await pool.query('SELECT domain FROM uml_endpoints WHERE id=$1 AND revoked=false',[id]);
 if(!origin||!rows[0]||!originAllowed(origin,rows[0].domain))return fail('Origin not allowed',403);
 return new Response(null,{status:204,headers:{...cors(req),'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Stainless-Lang, X-Stainless-Package-Version, X-Stainless-OS, X-Stainless-Arch, X-Stainless-Runtime, X-Stainless-Runtime-Version, X-Stainless-Retry-Count, X-Stainless-Timeout'}});
}
export async function POST(req:Request,{params}:Context) {
 const {id}=await params,endpoint=await authorize(id,req,true);
 if(!endpoint){const origin=req.headers.get('origin');const {rows}=await pool.query('SELECT domain FROM uml_endpoints WHERE id=$1 AND revoked=false',[id]);return fail('Invalid key or origin',401,origin&&rows[0]&&originAllowed(origin,rows[0].domain)?cors(req):{})}
 const headers=cors(req);
 if(endpoint.paused)return fail('Endpoint is paused',503,headers);
 if(!endpoint.image_provider||!endpoint.image_model)return fail('Image generation is not enabled for this endpoint',400,headers);
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return fail('Expected a JSON object',400,headers)}
 if(Object.keys(body).some(k=>!['model','prompt','n'].includes(k))||typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>32000||(body.n!==undefined&&body.n!==1))return fail('Provide a prompt and request one image; other image options are not supported',400,headers);
 const shared=await getSettings(),settings={...shared,terms:endpoint.terms??'',termsVersion:endpoint.terms_version};
 const logId=await createLog(endpoint,{...body,operation:'image_generation'},settings,'image');
 if(!settings.terms.trim()||!settings.termsVersion){await updateLog(logId,'guard_error','Usage terms are not configured');await finishLog(logId,'failed','Usage terms are not configured');return fail('Endpoint is not ready; contact the endpoint owner',503,headers)}
 let verdict:{verdict:string;reason:string};
 try {await pool.query('UPDATE uml_logs SET guard_model=$2,guard_provider=$3 WHERE id=$1',[logId,settings.guardModel,settings.guardProvider]);verdict=await screen(body,settings,logId)}
 catch {await updateLog(logId,'guard_error','Guard provider unavailable or returned an invalid verdict');await finishLog(logId,'failed','Screening unavailable');return fail('Screening unavailable; request blocked',503,headers)}
 if(verdict.verdict==='violation'){
  const message=await applyViolation(id,logId,verdict.reason,endpoint.revoke_on_violation);
  return fail(message,endpoint.revoke_on_violation?403:503,headers);
 }
 await updateLog(logId,verdict.verdict,verdict.reason);
 const current=await authorize(id,req,true);
 if(current?.paused){await finishLog(logId,'failed','Endpoint paused before execution');return fail('Endpoint is paused',503,headers)}
 if(!current){await finishLog(logId,'failed','Key revoked before execution');return fail('Key revoked',403,headers)}
 if(current.terms_version!==endpoint.terms_version||current.image_provider!==endpoint.image_provider||current.image_model!==endpoint.image_model){await finishLog(logId,'failed','Endpoint settings changed during screening');return fail('Endpoint settings changed; retry the request',409,headers)}
 if(!available(endpoint.image_provider)){await finishLog(logId,'failed','Image provider is not configured');return fail('Image provider is not configured',503,headers)}
 const executionStarted=Date.now();
 let stage='database update';
 try {await pool.query('UPDATE uml_logs SET execution_model=$2,execution_provider=$3 WHERE id=$1',[logId,endpoint.image_model,endpoint.image_provider]);stage='provider request';const image=await withTrackedUsage({provider:endpoint.image_provider,model:endpoint.image_model,operation:'images',logId,kind:'image'},record=>generateImage(endpoint.image_provider!,endpoint.image_model!,body.prompt as string,record));stage='authorization recheck';const finalEndpoint=await authorize(id,req,true);if(finalEndpoint?.paused){await finishLog(logId,'failed','Endpoint paused before response');return fail('Endpoint is paused',503,headers)}if(!finalEndpoint){await finishLog(logId,'failed','Key revoked before response');return fail('Key revoked',403,headers)}stage='success logging';await finishLog(logId,'succeeded');return Response.json({created:Math.floor(Date.now()/1000),data:[{b64_json:image}]},{headers})}
 catch(error) {const reason=stage==='provider request'?imageFailureReason(error):`Image generation failed during ${stage}`;console.error('Image generation failed',JSON.stringify({logId,provider:endpoint.image_provider,model:endpoint.image_model,elapsed_ms:Date.now()-executionStarted,stage,reason,details:imageFailureDetails(error)}));await finishLog(logId,'failed',reason);return fail(reason,502,headers)}
}
