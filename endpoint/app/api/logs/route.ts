import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import {requestDetails} from '../../../lib/activity-request';
export async function GET(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const params=new URL(req.url).searchParams;
 const timezone=params.get('timezone')||'UTC';
 const domain=params.get('domain')?.trim().toLowerCase()||null;
 const internalOnly=params.get('scope')==='internal';
 if(internalOnly && domain)return Response.json({error:'Choose either a domain or internal activity'},{status:400});
 if(domain && domain.length>253)return Response.json({error:'Invalid domain'},{status:400});
 if(timezone.length>128)return Response.json({error:'Invalid timezone'},{status:400});
 const valid=await pool.query('SELECT name FROM pg_timezone_names WHERE name=$1',[timezone]);
 if(!valid.rowCount)return Response.json({error:'Invalid timezone'},{status:400});
 const [logs,internal,totals,domains]=await Promise.all([
  internalOnly ? Promise.resolve({rows:[]}) : pool.query(`SELECT l.*, COALESCE((SELECT json_agg(to_jsonb(u) ORDER BY u.created_at) FROM uml_model_usage u WHERE u.log_id=l.id),'[]'::json) AS usage, ((l.guard_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation='guard')) OR (l.execution_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation IN ('responses','images')))) AS missing_usage FROM uml_logs l WHERE ($1::text IS NULL OR lower(l.domain)=$1) ORDER BY l.created_at DESC LIMIT 500`,[domain]),
  domain ? Promise.resolve({rows:[]}) : pool.query('SELECT * FROM uml_model_usage WHERE log_id IS NULL ORDER BY created_at DESC LIMIT 500'),
  pool.query(`WITH boundaries AS (SELECT 'today' AS period,date_trunc('day',now() AT TIME ZONE $1) AT TIME ZONE $1 AS since UNION ALL SELECT 'week',date_trunc('week',now() AT TIME ZONE $1) AT TIME ZONE $1 UNION ALL SELECT 'month',date_trunc('month',now() AT TIME ZONE $1) AT TIME ZONE $1),
   scoped_logs AS (SELECT * FROM uml_logs WHERE NOT $3::boolean AND ($2::text IS NULL OR lower(domain)=$2)),
   scoped_usage AS (SELECT u.* FROM uml_model_usage u LEFT JOIN uml_logs l ON l.id=u.log_id WHERE CASE WHEN $3::boolean THEN u.log_id IS NULL ELSE $2::text IS NULL OR lower(l.domain)=$2 END),
   classified AS (SELECT u.*,CASE WHEN l.id IS NOT NULL THEN COALESCE(l.request_type,'unknown') WHEN u.request_kind IN ('text','image') THEN u.request_kind WHEN u.operation='images' THEN 'image' WHEN u.operation IN ('model_test','model_validation') THEN 'unknown' ELSE 'text' END AS cost_kind FROM scoped_usage u LEFT JOIN uml_logs l ON l.id=u.log_id)
   SELECT b.period,COALESCE((SELECT SUM(u.estimated_cost) FROM scoped_usage u WHERE u.created_at>=b.since),0)::float8 AS total,
   COALESCE((SELECT SUM(estimated_cost) FROM classified WHERE created_at>=b.since AND cost_kind='text'),0)::float8 AS text_cost,
   COALESCE((SELECT SUM(estimated_cost) FROM classified WHERE created_at>=b.since AND cost_kind='image'),0)::float8 AS image_cost,
   COALESCE((SELECT SUM(estimated_cost) FROM classified WHERE created_at>=b.since AND cost_kind NOT IN ('text','image')),0)::float8 AS other_cost,
   (SELECT count(*)::int FROM scoped_usage u WHERE u.created_at>=b.since) AS calls,
   (SELECT count(*)::int FROM scoped_usage u WHERE u.created_at>=b.since AND u.estimated_cost IS NOT NULL) AS priced,
   (SELECT count(*)::int FROM scoped_usage u WHERE u.created_at>=b.since AND (u.status<>'reported' OR NOT u.estimate_complete OR u.estimated_cost IS NULL)) AS incomplete,
   (SELECT count(*)::int FROM scoped_logs l WHERE l.created_at>=b.since AND (NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id) OR (l.guard_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation='guard')) OR (l.execution_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation IN ('responses','images'))))) AS untracked
   FROM boundaries b`,[timezone,domain,internalOnly]),
  pool.query("SELECT DISTINCT lower(domain) AS domain FROM uml_logs WHERE domain IS NOT NULL ORDER BY domain"),
 ]);
 const ids=[...new Set(logs.rows.flatMap(log=>requestDetails(log.request).files).filter(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))];
 const files=ids.length?(await pool.query('SELECT id,filename FROM uml_context_files WHERE id=ANY($1::uuid[])',[ids])).rows:[];
 return Response.json({logs:logs.rows,internal:internal.rows,totals:totals.rows,timezone,files,domains:domains.rows.map(row=>row.domain)},{headers:{'Cache-Control':'private, no-store'}});
}
