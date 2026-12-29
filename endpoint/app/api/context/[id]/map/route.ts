import {after} from 'next/server';
import {isAdmin} from '../../../../../lib/auth';
import {pool} from '../../../../../lib/db';
import {available,type Provider} from '../../../../../lib/providers';
import {mapDomains,validateDomains,countMapTokens} from '../../../../../lib/context-map';
import type {ContextProvider} from '../../../../../lib/context-files';
import {providerFile} from '../../../../../lib/context-access';
import {mapFailureMessage} from '../../../../../lib/context-map-errors';
export const maxDuration=300;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 let body:{provider?:string;model?:string};try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 const {provider,model}=body;
 if(!provider||!model||!['openai','anthropic','gemini'].includes(provider)||!available(provider as Provider))return Response.json({error:'Choose an available model.'},{status:400});
 const client=await pool.connect();let pages:number;
 try {
  await client.query('BEGIN');
  const file=await client.query("SELECT page_count FROM uml_context_files WHERE id=$1 AND status='ready' FOR UPDATE",[id]);
  if(!file.rowCount||!file.rows[0].page_count){await client.query('ROLLBACK');return Response.json({error:'A readable PDF with a known page count is required.'},{status:400})}
  const selected=await client.query("SELECT 1 FROM uml_models WHERE provider=$1 AND model=$2 AND kind='text'",[provider,model]);
  if(!selected.rowCount){await client.query('ROLLBACK');return Response.json({error:'Choose a configured text model.'},{status:400})}
  const old=await client.query('SELECT * FROM uml_context_maps WHERE file_id=$1',[id]);const prev=old.rows[0];
  if(prev?.status==='computing'&&Date.now()-new Date(prev.updated_at).getTime()<300000){await client.query('ROLLBACK');return Response.json({error:'A map is already being created.'},{status:409})}
  pages=file.rows[0].page_count;
  const resume=prev && prev.status!=='ready' && prev.provider===provider && prev.model===model && prev.page_count===pages && prev.map_type==='domain_v2';
  if(!prev) await client.query(`INSERT INTO uml_context_maps(file_id,provider,model,status,page_count,error,input_tokens,updated_at,map_type) VALUES($1,$2,$3,'computing',$4,NULL,NULL,now(),'domain_v2')`,[id,provider,model,pages]);
  else await client.query(`UPDATE uml_context_maps SET provider=$2,model=$3,status='computing',page_count=$4,error=NULL,input_tokens=NULL,updated_at=now(),map_type='domain_v2' WHERE file_id=$1`,[id,provider,model,pages]);
  if(!resume){await client.query('DELETE FROM uml_context_map_pages WHERE file_id=$1',[id]);await client.query('DELETE FROM uml_context_map_domains WHERE file_id=$1',[id]);}
  await client.query('COMMIT');
 } catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
 after(async()=>{
  let stage:'file'|'model'|'save'='file';
  try {
   const started=Date.now(),deadline=started+255000;
   const ref=await providerFile(id,provider as ContextProvider);
   let mapped=await pool.query('SELECT name,start_page,end_page,topics FROM uml_context_map_domains WHERE file_id=$1 ORDER BY start_page',[id]);
   if(mapped.rows.length)validateDomains(mapped.rows,pages);
   while(!mapped.rows.length||mapped.rows[mapped.rows.length-1].end_page<pages) {
    const first=mapped.rows.length?mapped.rows[mapped.rows.length-1].end_page+1:1;
    if(Date.now()>=deadline-10000) {
     await pool.query("UPDATE uml_context_maps SET status='failed',error=$2,updated_at=now() WHERE file_id=$1",[id,`Mapped ${first-1} of ${pages} pages. Resume to continue from page ${first}.`]);return;
    }
    {
     const remaining=deadline-Date.now();
     if(remaining<=0)throw new DOMException('Mapping deadline reached','TimeoutError');
     stage='model';
     const batch=await mapDomains(provider as ContextProvider,model!,ref,pages,first,Math.min(240000,remaining));
     stage='save';
     const connection=await pool.connect();
     try {
      await connection.query('BEGIN');
      for(const domain of batch)await connection.query('INSERT INTO uml_context_map_domains(file_id,start_page,end_page,name,topics) VALUES($1,$2,$3,$4,$5)',[id,domain.start_page,domain.end_page,domain.name,JSON.stringify(domain.topics)]);
      await connection.query('UPDATE uml_context_maps SET updated_at=now() WHERE file_id=$1',[id]);
      await connection.query('COMMIT');
     } catch(error){await connection.query('ROLLBACK');throw error;} finally {connection.release();}
    }
    mapped=await pool.query('SELECT name,start_page,end_page,topics FROM uml_context_map_domains WHERE file_id=$1 ORDER BY start_page',[id]);
   }
   stage='model';
   const tokens=await countMapTokens(provider as ContextProvider,model!,JSON.stringify({domains:mapped.rows}));
   stage='save';
   await pool.query("UPDATE uml_context_maps SET status='ready',input_tokens=$2,error=NULL,updated_at=now() WHERE file_id=$1",[id,tokens]);
  } catch(error) {const message=mapFailureMessage(error,stage);console.error('PDF map generation failed',{stage,provider,model,errorName:error instanceof Error?error.name:'Error'});try{await pool.query("UPDATE uml_context_maps SET status='failed',error=$2,updated_at=now() WHERE file_id=$1",[id,message]);}catch{console.error('Could not record PDF map failure',{stage});}}
 });
 return Response.json({scheduled:true},{status:202});
}

export async function PATCH(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 let body:unknown;try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||typeof (body as {enabled?:unknown}).enabled!=='boolean')return Response.json({error:'Specify whether the map is enabled.'},{status:400});
 const {rows}=await pool.query("UPDATE uml_context_maps SET enabled=$2 WHERE file_id=$1 AND status='ready' RETURNING enabled",[id,(body as {enabled:boolean}).enabled]);
 if(!rows.length)return Response.json({error:'A completed file map was not found.'},{status:404});
 return Response.json({enabled:rows[0].enabled});
}
