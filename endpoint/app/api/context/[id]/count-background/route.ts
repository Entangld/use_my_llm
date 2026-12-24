import { after } from 'next/server';
import { isAdmin } from '../../../../../lib/auth';
import { pool } from '../../../../../lib/db';
import { available, type Provider } from '../../../../../lib/providers';
import { POST as countModel } from '../count/route';

export const maxDuration=300;
const computing='__computing__';
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 const found=await pool.query("SELECT 1 FROM uml_context_files WHERE id=$1 AND status='ready'",[id]);
 if(!found.rowCount)return Response.json({error:'File not found or upload incomplete'},{status:404});
 const {rows}=await pool.query("SELECT provider,model FROM uml_models WHERE kind='text' ORDER BY provider,model");
 const scheduled:{provider:string;model:string}[]=[];
 const seen=new Set<string>();
 for(const item of rows) {
  if(!available(item.provider as Provider)||seen.has(item.provider))continue;
  seen.add(item.provider);
  const claim=await pool.query(`INSERT INTO uml_context_provider_counts(file_id,provider,count_model,input_tokens,error,counted_at) VALUES($1,$2,$3,NULL,$4,now())
   ON CONFLICT(file_id,provider) DO UPDATE SET count_model=EXCLUDED.count_model,input_tokens=NULL,error=EXCLUDED.error,counted_at=now()
   WHERE uml_context_provider_counts.error IS DISTINCT FROM $4 OR uml_context_provider_counts.counted_at < now() - interval '5 minutes' RETURNING count_model`,[id,item.provider,item.model,computing]);
  if(claim.rowCount)scheduled.push(item);
 }
 const headers=new Headers(req.headers),url=req.url;
 after(async()=>{
  let index=0;const deadline=Date.now()+160_000;
  async function worker() {
   while(index<scheduled.length && Date.now()<deadline) {
    const item=scheduled[index++];
    try {
     const response=await countModel(new Request(url,{method:'POST',headers,body:JSON.stringify(item)}),{params:Promise.resolve({id})});
     if(!response.ok)console.error('Background PDF token count failed',{provider:item.provider,model:item.model,status:response.status});
    } catch {console.error('Background PDF token count failed',{provider:item.provider,model:item.model});}
   }
  }
  try {await Promise.all(Array.from({length:Math.min(3,scheduled.length)},()=>worker()));}
  finally {
   try {await pool.query("UPDATE uml_context_provider_counts SET error='Counting was interrupted. Refresh token counts to retry.',counted_at=now() WHERE file_id=$1 AND error=$2 AND (provider,count_model) IN (SELECT provider,model FROM jsonb_to_recordset($3::jsonb) AS x(provider text,model text))",[id,computing,JSON.stringify(scheduled)]);} catch { /* A later refresh can recover stale work. */ }
  }
 });
 return Response.json({scheduled:scheduled.length},{status:202});
}
