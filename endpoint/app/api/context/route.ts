import { randomUUID } from 'node:crypto';
import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { MAX_FILE_SIZE, validFilename, uniqueFilename, displayUniqueFilenames } from '../../../lib/context-files';
import { contextFileEstimate } from '../../../lib/context-cost';
import { providerAvailability } from '../../../lib/providers';

export async function GET(req: Request) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 const { rows } = await pool.query(`SELECT f.id, f.filename, f.size_bytes, f.status, f.created_at, f.page_count, (SELECT json_build_object('provider',fm.provider,'model',fm.model,'thresholdPercent',fm.threshold_percent) FROM uml_context_file_models fm WHERE fm.file_id=f.id) AS file_model,
  COALESCE((SELECT json_agg(json_build_object('provider', p.provider, 'fileId', p.provider_file_id, 'expiresAt', p.expires_at, 'uploadedAt', p.uploaded_at)) FROM uml_context_provider_files p WHERE p.file_id=f.id), '[]'::json) AS providers
  FROM uml_context_files f ORDER BY f.created_at DESC`);
 const models = await pool.query(`SELECT m.provider,m.model,m.input_price::float8 AS "inputPrice",m.long_context_pricing AS "longContextPricing" FROM uml_models m WHERE m.kind='text' ORDER BY m.provider,m.model`);
 const counts = await pool.query('SELECT file_id,provider,count_model,input_tokens::float8 AS input_tokens,error,counted_at FROM uml_context_provider_counts');
 const maps = await pool.query(`SELECT m.*,
  CASE WHEN m.map_type IN ('domain','domain_v2') THEN COALESCE((SELECT max(d.end_page) FROM uml_context_map_domains d WHERE d.file_id=m.file_id),0) ELSE (SELECT count(*)::int FROM uml_context_map_pages p WHERE p.file_id=m.file_id) END AS completed_pages,
  COALESCE((SELECT json_agg(json_build_object('page',p.page,'summary',p.info->>'summary','topics',p.info->'topics') ORDER BY p.page) FROM uml_context_map_pages p WHERE p.file_id=m.file_id),'[]'::json) AS pages,
  COALESCE((SELECT json_agg(json_build_object('name',d.name,'start_page',d.start_page,'end_page',d.end_page,'topics',d.topics) ORDER BY d.start_page) FROM uml_context_map_domains d WHERE d.file_id=m.file_id),'[]'::json) AS domains
  FROM uml_context_maps m`);
 const availability=providerAvailability();
 for (const file of rows) {const map=maps.rows.find(m=>m.file_id===file.id);const topics=map?.map_type==='domain_v2'&&Array.isArray(map.domains)?map.domains.flatMap((domain:{topics?:unknown[]})=>Array.isArray(domain.topics)?domain.topics:[]).filter((topic:unknown)=>topic&&typeof topic==='object'):[];file.page_map=map?{...map,reviewed_topics:topics.filter((topic:{reviewed?:boolean;review_version?:number})=>topic.reviewed===true&&topic.review_version===2).length,total_topics:topics.length,reviewed_domains:(map.domains??[]).filter((domain:{topics?:{reviewed?:boolean;review_version?:number}[]})=>Array.isArray(domain.topics)&&domain.topics.length>0&&domain.topics.every(topic=>typeof topic==='object'&&topic!==null&&topic.reviewed===true&&topic.review_version===2)).length,total_domains:(map.domains??[]).length,current_domain:(map.domains??[]).find((domain:{topics?:{reviewed?:boolean;review_version?:number}[]})=>Array.isArray(domain.topics)&&domain.topics.some(topic=>typeof topic==='object'&&topic!==null&&(topic.reviewed!==true||topic.review_version!==2)))?.name??null,phase:map.detailed===true&&map.map_type==='domain_v2'&&Number(map.completed_pages)>=map.page_count?'review':'index',status:map.status==='computing'&&Date.now()-new Date(map.updated_at).getTime()>300000?'failed':map.status,error:map.status==='computing'&&Date.now()-new Date(map.updated_at).getTime()>300000?'Map creation was interrupted. Resume to continue from the last saved work.':map.error}:null;file.model_estimates = models.rows.filter(m=>availability[m.provider as keyof typeof availability]).map(m=>{
  const result=counts.rows.find(c=>c.file_id===file.id&&c.provider===m.provider);
  const tokens=result?.input_tokens??null;
  const computing=result?.error==='__computing__' && Date.now()-new Date(result.counted_at).getTime()<300_000;
  const error=result?.error==='__computing__' ? (computing ? null : 'Counting was interrupted. Refresh token counts to retry.') : result?.error??null;
  return {provider:m.provider,model:m.model,inputTokens:tokens,countModel:result?.count_model??null,error,computing,countedAt:result?.counted_at??null,...contextFileEstimate(tokens,m.inputPrice,m.longContextPricing)};
 });}
 return Response.json({ files: displayUniqueFilenames(rows), availability }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
 if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
 let body: { filename?: unknown; size?: unknown };
 try { body = await req.json(); } catch { return Response.json({ error: 'Invalid request' }, { status: 400 }); }
 if (!validFilename(body?.filename) || typeof body.size !== 'number' || !Number.isSafeInteger(body.size) || body.size < 5 || body.size > MAX_FILE_SIZE) return Response.json({ error: 'Choose a PDF smaller than 50 MB.' }, { status: 400 });
 const id = randomUUID();
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('uml_context_filenames', 0))");
  const existing=await client.query('SELECT filename FROM uml_context_files');
  const filename=uniqueFilename(body.filename,existing.rows.map(row=>row.filename));
  await client.query('INSERT INTO uml_context_files(id,filename,size_bytes) VALUES($1,$2,$3)', [id, filename, body.size]);
  await client.query('COMMIT');
 } catch(error) {await client.query('ROLLBACK');throw error;} finally {client.release();}
 return Response.json({ id }, { status: 201 });
}
