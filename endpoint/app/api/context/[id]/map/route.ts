import {after} from 'next/server';
import {isAdmin} from '../../../../../lib/auth';
import {pool} from '../../../../../lib/db';
import {available,type Provider} from '../../../../../lib/providers';
import {mapDomains,validateDomains,reviewMapTopics,countMapTokens,uploadSelectedPages} from '../../../../../lib/context-map';
import {deleteContextFromProvider} from '../../../../../lib/context-providers';
import type {ContextProvider} from '../../../../../lib/context-files';
import {providerFile} from '../../../../../lib/context-access';
import {mapFailureMessage} from '../../../../../lib/context-map-errors';
export const maxDuration=300;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 let body:{provider?:string;model?:string;detailed?:unknown};try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 const {provider,model}=body;
 if(body.detailed!==undefined&&typeof body.detailed!=='boolean')return Response.json({error:'Invalid detailed map setting.'},{status:400});
 const detailed=body.detailed===true;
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
  const resume=prev && prev.status!=='ready' && prev.provider===provider && prev.model===model && prev.page_count===pages && prev.map_type==='domain_v2' && prev.detailed===detailed;
  if(!prev) await client.query(`INSERT INTO uml_context_maps(file_id,provider,model,status,page_count,error,input_tokens,updated_at,map_type,detailed) VALUES($1,$2,$3,'computing',$4,NULL,NULL,now(),'domain_v2',$5)`,[id,provider,model,pages,detailed]);
  else await client.query(`UPDATE uml_context_maps SET provider=$2,model=$3,status='computing',page_count=$4,error=NULL,input_tokens=NULL,updated_at=now(),map_type='domain_v2',detailed=$5 WHERE file_id=$1`,[id,provider,model,pages,detailed]);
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
   // Each domain is reviewed independently; completed turns remain available on retry.
   if(detailed) {
    const pending:{topic_id:number;domain:string;name:string;start_page:number;end_page:number;domainIndex:number;topicIndex:number}[]=[];
    let topicId=0;
    for(const [domainIndex,domain] of mapped.rows.entries())for(const [topicIndex,topic] of domain.topics.entries()) {
     topicId++;
     if(typeof topic!=='string' && (topic.reviewed!==true || topic.review_version!==2))pending.push({topic_id:topicId,domain:domain.name,name:topic.name,start_page:topic.start_page,end_page:topic.end_page,domainIndex,topicIndex});
    }
    stage='model';
    const domainIndexes=[...new Set(pending.map(item=>item.domainIndex))];
    const outcomes=await Promise.allSettled(domainIndexes.map(async domainIndex=>{
     const domainTopics=pending.filter(item=>item.domainIndex===domainIndex);
     const domain=mapped.rows[domainIndex];
     const subset=await uploadSelectedPages(id,Array.from({length:domain.end_page-domain.start_page+1},(_,i)=>domain.start_page+i),provider as ContextProvider);
     try {
     let offset=0;
     while(offset<domainTopics.length) {
      const remaining=deadline-Date.now();
      if(remaining<=10000)throw new DOMException('The second pass paused before completing its review. Resume to continue.','TimeoutError');
      const batch=domainTopics.slice(offset);
      const reviews=await reviewMapTopics(provider as ContextProvider,model!,subset,pages,batch.map(({topic_id,domain,name,start_page,end_page})=>({topic_id,domain,name,start_page,end_page})),Math.min(240000,remaining-10000),{start_page:domain.start_page,end_page:domain.end_page});
      const updatedTopics=[...domain.topics];
      for(const [index,review] of reviews.entries()) {
       const item=batch[index];
       updatedTopics[item.topicIndex]={...updatedTopics[item.topicIndex],reviewed:true,review_version:2,subtopics:review.subtopics,off_topic:review.off_topic,references:[]};
      }
      const connection=await pool.connect();
      try {
       await connection.query('BEGIN');
       await connection.query('UPDATE uml_context_map_domains SET topics=$3 WHERE file_id=$1 AND start_page=$2',[id,domain.start_page,JSON.stringify(updatedTopics)]);
       await connection.query('UPDATE uml_context_maps SET updated_at=now() WHERE file_id=$1',[id]);
       await connection.query('COMMIT');
      } catch(error){await connection.query('ROLLBACK');throw error;} finally {connection.release();}
      domain.topics=updatedTopics;
      offset+=reviews.length;
     }
     } finally {await deleteContextFromProvider(provider as ContextProvider,subset.fileId).catch(()=>console.error('Could not delete temporary domain PDF',{provider}));}
    }));
    const failed=outcomes.find((outcome):outcome is PromiseRejectedResult=>outcome.status==='rejected');
    if(failed)throw failed.reason;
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
