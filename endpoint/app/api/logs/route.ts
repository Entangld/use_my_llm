import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
export async function GET(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const timezone=new URL(req.url).searchParams.get('timezone')||'UTC';
 if(timezone.length>128)return Response.json({error:'Invalid timezone'},{status:400});
 const valid=await pool.query('SELECT name FROM pg_timezone_names WHERE name=$1',[timezone]);
 if(!valid.rowCount)return Response.json({error:'Invalid timezone'},{status:400});
 const [logs,internal,totals]=await Promise.all([
  pool.query(`SELECT l.*, COALESCE((SELECT json_agg(to_jsonb(u) ORDER BY u.created_at) FROM uml_model_usage u WHERE u.log_id=l.id),'[]'::json) AS usage, ((l.guard_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation='guard')) OR (l.execution_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation IN ('responses','images')))) AS missing_usage FROM uml_logs l ORDER BY l.created_at DESC LIMIT 500`),
  pool.query('SELECT * FROM uml_model_usage WHERE log_id IS NULL ORDER BY created_at DESC LIMIT 500'),
  pool.query(`WITH boundaries AS (SELECT 'today' AS period,date_trunc('day',now() AT TIME ZONE $1) AT TIME ZONE $1 AS since UNION ALL SELECT 'week',date_trunc('week',now() AT TIME ZONE $1) AT TIME ZONE $1 UNION ALL SELECT 'month',date_trunc('month',now() AT TIME ZONE $1) AT TIME ZONE $1)
   SELECT b.period,COALESCE((SELECT SUM(u.estimated_cost) FROM uml_model_usage u WHERE u.created_at>=b.since),0)::float8 AS total,
   (SELECT count(*)::int FROM uml_model_usage u WHERE u.created_at>=b.since) AS calls,
   (SELECT count(*)::int FROM uml_model_usage u WHERE u.created_at>=b.since AND u.estimated_cost IS NOT NULL) AS priced,
   (SELECT count(*)::int FROM uml_model_usage u WHERE u.created_at>=b.since AND (u.status<>'reported' OR NOT u.estimate_complete OR u.estimated_cost IS NULL)) AS incomplete,
   (SELECT count(*)::int FROM uml_logs l WHERE l.created_at>=b.since AND (NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id) OR (l.guard_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation='guard')) OR (l.execution_model IS NOT NULL AND NOT EXISTS (SELECT 1 FROM uml_model_usage u WHERE u.log_id=l.id AND u.operation IN ('responses','images'))))) AS untracked
   FROM boundaries b`,[timezone]),
 ]);
 return Response.json({logs:logs.rows,internal:internal.rows,totals:totals.rows,timezone},{headers:{'Cache-Control':'private, no-store'}});
}
