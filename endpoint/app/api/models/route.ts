import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { available, type Provider } from '../../../lib/providers';
import { POST as testModel } from '../test-model/route';
import { generateImage } from '../../../lib/image-generation';
import { withTrackedUsage } from '../../../lib/cost-tracking';
export const maxDuration=60;

const providers=['openai','anthropic','gemini'];
function price(value:unknown):value is number {return typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1000000}
const fields=`provider,model,kind,long_context_pricing AS "longContextPricing",input_price::float8 AS "inputPrice",output_price::float8 AS "outputPrice",reasoning_supported AS "reasoningSupported",reasoning_pricing AS "reasoningPricing",reasoning_price::float8 AS "reasoningPrice",web_search_supported AS "webSearchSupported",web_search_price::float8 AS "webSearchPrice",web_search_unit AS "webSearchUnit",cache_read_price::float8 AS "cacheReadPrice",cache_write_5m_price::float8 AS "cacheWrite5mPrice",cache_write_1h_price::float8 AS "cacheWrite1hPrice",cache_write_30m_price::float8 AS "cacheWrite30mPrice",cache_write_12h_price::float8 AS "cacheWrite12hPrice"`;
function extra(body:Record<string,unknown>) {
 const reasoningSupported=body.reasoningSupported??null,reasoningPricing=body.reasoningPricing??null,reasoningPrice=body.reasoningPrice??null,webSearchSupported=body.webSearchSupported??null,webSearchPrice=body.webSearchPrice??null,webSearchUnit=body.webSearchUnit??null;
 if(![true,false,null].includes(reasoningSupported as boolean|null)||![true,false,null].includes(webSearchSupported as boolean|null)||![null,'output','separate'].includes(reasoningPricing as string|null)||![null,'calls','queries'].includes(webSearchUnit as string|null)||(reasoningPrice!==null&&!price(reasoningPrice))||(webSearchPrice!==null&&!price(webSearchPrice)))return null;
 if((reasoningSupported!==true&&(reasoningPricing!==null||reasoningPrice!==null))||(reasoningPricing!=='separate'&&reasoningPrice!==null)||(webSearchSupported!==true&&(webSearchPrice!==null||webSearchUnit!==null))||((webSearchPrice===null)!==(webSearchUnit===null)))return null;
 return [reasoningSupported,reasoningPricing,reasoningPrice,webSearchSupported,webSearchPrice,webSearchUnit];
}
const cacheKeys=['cacheReadPrice','cacheWrite5mPrice','cacheWrite1hPrice','cacheWrite30mPrice','cacheWrite12hPrice'] as const;
function cachePrices(body:Record<string,unknown>) {const values=cacheKeys.map(key=>body[key]??null);return values.every(value=>value===null||price(value))?values:null;}
function longContext(value:unknown):boolean {
 if(value===null)return true;
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 if(v.mode==='none')return Object.keys(v).every(k=>k==='mode');
 const keys=['mode','threshold','inputPrice','outputPrice','cacheReadPrice','cacheWrite5mPrice','cacheWrite1hPrice','cacheWrite30mPrice','cacheWrite12hPrice','reasoningPrice'];
 return v.mode==='tier'&&Number.isSafeInteger(v.threshold)&&Number(v.threshold)>0&&Object.keys(v).every(k=>keys.includes(k))&&keys.slice(2).every(k=>v[k]==null||price(v[k]));
}
export async function GET(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {rows}=await pool.query(`SELECT ${fields} FROM uml_models ORDER BY provider,model`);
 return Response.json(rows);
}
export async function POST(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Expected a JSON object'},{status:400});
 const {provider,model,inputPrice,outputPrice}=body,kind=body.kind??'text';
 const extended=extra(body),cache=cachePrices(body);if(!extended||!cache||!longContext(body.longContextPricing??null))return Response.json({error:'Enter valid optional pricing.'},{status:400});
 if(!providers.includes(provider)||!['text','image'].includes(kind)||(kind==='image'&&!['openai','gemini'].includes(provider))||typeof model!=='string'||!model.trim()||model.length>200||/[\r\n\0]/.test(model)||!price(inputPrice)||!price(outputPrice))return Response.json({error:'Enter a provider, model identifier and valid non-negative prices.'},{status:400});
 if(!available(provider as Provider))return Response.json({error:'This provider is not configured.'},{status:400});
 const existing=await pool.query('SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2',[provider,model.trim()]);
 if(existing.rowCount)return Response.json({error:'This model has already been added. Edit its pricing below.'},{status:409});
 if(kind==='image') {try{await withTrackedUsage({provider,model:model.trim(),operation:'model_validation',kind:'image'},record=>generateImage(provider,model.trim(),'The milky way as seen from earth',record))}catch{return Response.json({error:'Image model test failed. Check the provider and model identifier.'},{status:400})}}
 else {const testRequest=new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({provider,model:model.trim(),structuredOutputs:false,webSearch:false,usagePurpose:'model_validation',prompt:'Reply with the single word OK.'})});const test=await testModel(testRequest),result=await test.json();if(!test.ok||!result.passed)return Response.json({error:result.error||result.detail||'Model test failed.'},{status:400})}
 const inserted=await pool.query(`INSERT INTO uml_models(provider,model,input_price,output_price,kind,reasoning_supported,reasoning_pricing,reasoning_price,web_search_supported,web_search_price,web_search_unit,cache_read_price,cache_write_5m_price,cache_write_1h_price,cache_write_30m_price,cache_write_12h_price,long_context_pricing) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT DO NOTHING RETURNING ${fields}`,[provider,model.trim(),inputPrice,outputPrice,kind,...extended,...cache,body.longContextPricing??null]);
 if(!inserted.rowCount)return Response.json({error:'This model has already been added.'},{status:409});
 return Response.json(inserted.rows[0]);
}
export async function PATCH(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body;try{body=await req.json()}catch{return Response.json({error:'Expected a JSON object'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Expected a JSON object'},{status:400});
 const {provider,model,inputPrice,outputPrice}=body;
 if(!providers.includes(provider)||typeof model!=='string'||!price(inputPrice)||!price(outputPrice))return Response.json({error:'Enter valid non-negative prices.'},{status:400});
 const extended=extra(body),cache=cachePrices(body);if(!extended||!cache||!longContext(body.longContextPricing??null))return Response.json({error:'Enter valid optional pricing.'},{status:400});
 const cacheProvided=cacheKeys.map(key=>Object.hasOwn(body,key));
 const hasExtra=['reasoningSupported','reasoningPricing','reasoningPrice','webSearchSupported','webSearchPrice','webSearchUnit'].some(key=>Object.hasOwn(body,key));
 const result=await pool.query(`UPDATE uml_models SET input_price=$3,output_price=$4,reasoning_supported=CASE WHEN $11 THEN $5 ELSE reasoning_supported END,reasoning_pricing=CASE WHEN $11 THEN $6 ELSE reasoning_pricing END,reasoning_price=CASE WHEN $11 THEN $7 ELSE reasoning_price END,web_search_supported=CASE WHEN $11 THEN $8 ELSE web_search_supported END,web_search_price=CASE WHEN $11 THEN $9 ELSE web_search_price END,web_search_unit=CASE WHEN $11 THEN $10 ELSE web_search_unit END,cache_read_price=CASE WHEN $17 THEN $12 ELSE cache_read_price END,cache_write_5m_price=CASE WHEN $18 THEN $13 ELSE cache_write_5m_price END,cache_write_1h_price=CASE WHEN $19 THEN $14 ELSE cache_write_1h_price END,cache_write_30m_price=CASE WHEN $20 THEN $15 ELSE cache_write_30m_price END,cache_write_12h_price=CASE WHEN $21 THEN $16 ELSE cache_write_12h_price END  ,long_context_pricing=CASE WHEN $23 THEN $22 ELSE long_context_pricing END WHERE provider=$1 AND model=$2 RETURNING ${fields}`,[provider,model,inputPrice,outputPrice,...extended,hasExtra,...cache,...cacheProvided,body.longContextPricing??null,Object.hasOwn(body,'longContextPricing')]);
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
  AND NOT EXISTS (SELECT 1 FROM uml_context_file_models fm WHERE fm.provider=m.provider AND fm.model=m.model)
  AND NOT EXISTS (SELECT 1 FROM uml_context_auto_map am WHERE am.provider=m.provider AND am.model=m.model)
  RETURNING m.model`,[body.provider,body.model]);
 if(result.rowCount)return Response.json({deleted:true});
 const exists=await pool.query('SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2',[body.provider,body.model]);
 return exists.rowCount?Response.json({error:'This model is used by the guard, an active endpoint, or a context file setting. Change those settings before deleting it.'},{status:409}):Response.json({error:'Model not found.'},{status:404});
}
