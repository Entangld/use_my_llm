import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { available, type Provider } from '../../../../../lib/providers';

type Context = { params: Promise<{ id: string }> };
export async function PUT(req: Request, { params }: Context) {
 if (!await isAdmin(req.headers)) return Response.json({error:'Unauthorized'}, {status:401});
 const {id} = await params;
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return Response.json({error:'Invalid file ID'}, {status:400});
 let body: {provider?: unknown; model?: unknown; thresholdPercent?: unknown};
 try { body=await req.json(); } catch { return Response.json({error:'Invalid request'}, {status:400}); }
 if (!body || typeof body!=='object' || Array.isArray(body)) return Response.json({error:'Invalid request'}, {status:400});
 const file=await pool.query("SELECT 1 FROM uml_context_files WHERE id=$1 AND status='ready'",[id]);
 if (!file.rowCount) return Response.json({error:'File not found'}, {status:404});
 if (body.provider===null && body.model===null) {
  await pool.query('DELETE FROM uml_context_file_models WHERE file_id=$1',[id]);
  return Response.json({file_model:null});
 }
 if (typeof body.provider!=='string' || !['openai','anthropic','gemini'].includes(body.provider) || typeof body.model!=='string' || !body.model || body.model.length>200)
  return Response.json({error:'Choose a valid text model.'}, {status:400});
 if (body.thresholdPercent!==null && (!Number.isInteger(body.thresholdPercent) || (body.thresholdPercent as number)<0 || (body.thresholdPercent as number)>100)) return Response.json({error:'Choose a threshold between 0 and 100 percent, or disable it.'}, {status:400});
 if (!available(body.provider as Provider)) return Response.json({error:'This provider is not configured.'}, {status:400});
 const model=await pool.query("SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2 AND kind='text'",[body.provider,body.model]);
 if (!model.rowCount) return Response.json({error:'Model not found.'}, {status:404});
 try {
  await pool.query('INSERT INTO uml_context_file_models(file_id,provider,model,threshold_percent) VALUES($1,$2,$3,$4) ON CONFLICT(file_id) DO UPDATE SET provider=EXCLUDED.provider,model=EXCLUDED.model,threshold_percent=EXCLUDED.threshold_percent',[id,body.provider,body.model,body.thresholdPercent]);
 } catch (error) {
  if ((error as {code?:string}).code==='23503') return Response.json({error:'The file or model is no longer available.'},{status:409});
  throw error;
 }
 return Response.json({file_model:{provider:body.provider,model:body.model,thresholdPercent:body.thresholdPercent}});
}
