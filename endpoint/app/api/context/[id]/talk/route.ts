import {isAdmin} from '../../../../../lib/auth';
import {pool} from '../../../../../lib/db';
import {available,type Provider} from '../../../../../lib/providers';
import {providerFile} from '../../../../../lib/context-access';
import {selectMapPages,selectDomainPages,uploadSelectedPages,type SelectedTopic} from '../../../../../lib/context-map';
import {deleteContextFromProvider} from '../../../../../lib/context-providers';
import {nativeGenerate} from '../../../../../lib/native-providers';
import {withTrackedUsage,type UsageEstimate} from '../../../../../lib/cost-tracking';
import type {ContextProvider} from '../../../../../lib/context-files';
import type {FileMapUsage} from '../../../../../lib/file-map-usage';
export const maxDuration=300;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:'Invalid file ID'},{status:400});
 let body:{provider?:unknown;model?:unknown;question?:unknown;mode?:unknown;history?:unknown};try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 const {provider,model,question,mode,history}=body;
 if(typeof provider!=='string'||!['openai','anthropic','gemini'].includes(provider)||!available(provider as Provider)||typeof model!=='string'||!model.trim()||typeof question!=='string'||!question.trim()||question.length>10000||!['whole','map'].includes(mode as string))return Response.json({error:'Choose an available model, a method and a question.'},{status:400});
 if(history!==undefined&&(!Array.isArray(history)||history.length>20||history.some(x=>!x||typeof x!=='object'||!['user','assistant'].includes(x.role)||typeof x.text!=='string'||x.text.length>10000)))return Response.json({error:'Invalid conversation history.'},{status:400});
 const conversation=Array.isArray(history)?history:[];
 if(conversation.reduce((n,x)=>n+x.text.length,0)>30000)return Response.json({error:'Conversation history is too long. Start a new conversation.'},{status:400});
 const exists=await pool.query("SELECT f.id,f.filename FROM uml_context_files f JOIN uml_models m ON m.provider=$2 AND m.model=$3 AND m.kind='text' WHERE f.id=$1 AND f.status='ready'",[id,provider,model]);
 if(!exists.rowCount)return Response.json({error:'File or model not found.'},{status:404});
 const prompt=conversation.length?`Conversation so far:\n${conversation.map(x=>`${x.role==='user'?'User':'Assistant'}: ${x.text}`).join('\n')}\n\nUser: ${question}`:question;
 const estimates:UsageEstimate[]=[];const recordEstimate=(estimate:UsageEstimate)=>estimates.push(estimate);
 const signal=AbortSignal.any([req.signal,AbortSignal.timeout(270000)]);
 let temporary:string|null=null,pages:number[]|null=null,usedWhole=mode==='whole',selectedTopics:SelectedTopic[]|null=null,fileMapUsage:FileMapUsage[]|undefined;
 try {
  let ref:{fileId:string;uri:string|null};
  if(mode==='map') {
   const mapped=await pool.query("SELECT provider,model,page_count,map_type FROM uml_context_maps WHERE file_id=$1 AND status='ready'",[id]);
   if(!mapped.rowCount)return Response.json({error:'Create a page map for this file first.'},{status:400});
   const map=mapped.rows[0];
   if((map.map_type==='domain'||map.map_type==='domain_v2')) {
    const domains=await pool.query('SELECT name,start_page,end_page,topics FROM uml_context_map_domains WHERE file_id=$1 ORDER BY start_page',[id]);
    pages=await selectDomainPages(provider as ContextProvider,model,prompt,domains.rows,map.page_count,undefined,signal,recordEstimate,topics=>{selectedTopics=topics});
   } else {
    const entries=await pool.query('SELECT page,info FROM uml_context_map_pages WHERE file_id=$1 ORDER BY page',[id]);
    if(entries.rowCount!==map.page_count)return Response.json({error:'The page map is incomplete.'},{status:409});
    pages=await selectMapPages(provider as ContextProvider,model,prompt,entries.rows,undefined,signal,recordEstimate);
    const selectedPages=new Set(pages);selectedTopics=entries.rows.filter(row=>selectedPages.has(row.page)).flatMap(row=>Array.isArray(row.info?.topics)?row.info.topics.filter((topic:unknown)=>typeof topic==='string').map((name:string)=>({domain:null,name,start_page:row.page,end_page:row.page,rangeSource:'page' as const})):[]);
   }
   if(pages.length && pages.length<map.page_count){const upload=await uploadSelectedPages(id,pages,provider as ContextProvider);temporary=upload.fileId;ref={fileId:upload.fileId,uri:upload.uri};}
   else {usedWhole=true;ref=await providerFile(id,provider as ContextProvider);}
   fileMapUsage=[{fileId:id,filename:exists.rows[0].filename??id,selectedPages:usedWhole?map.page_count:pages.length,totalPages:map.page_count,usedWhole}];
  } else ref=await providerFile(id,provider as ContextProvider);
  signal.throwIfAborted();
  const answer=await withTrackedUsage({provider,model,operation:'context_talk',onEstimate:recordEstimate,fileMapUsage},async record=>{
   if(provider!=='openai')return (await nativeGenerate({provider:provider as 'anthropic'|'gemini',model,input:prompt,fileParts:[{text:prompt},{fileId:ref.fileId,uri:ref.uri}],timeout:270000,signal,onUsage:record})).text;
   const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model,store:false,input:[{role:'user',content:[{type:'input_text',text:prompt},{type:'input_file',file_id:ref.fileId}]}]}),redirect:'error',signal});
   if(!response.ok)throw Error('Provider request failed');const data=await response.json();await record(data);
   if(data.status!=='completed'||!Array.isArray(data.output))throw Error('Model response was incomplete');
   const result=data.output.flatMap((item:{type:string;content?:{type:string;text?:string}[]})=>item.type==='message'?(item.content??[]).filter(p=>p.type==='output_text').map(p=>p.text??''):[]).join('');if(!result.trim())throw Error('Model response was empty');return result;
  });
  const expected=mode==='map'?2:1,known=estimates.filter(e=>e.estimatedCost!==null);
  const cost={amount:known.length?known.reduce((sum,e)=>sum+e.estimatedCost!,0):null,complete:estimates.length===expected&&estimates.every(e=>e.complete&&e.estimatedCost!==null),notes:estimates.flatMap(e=>e.notes)};
  return Response.json({answer,pages,usedWhole,selectedTopics,cost},{headers:{'Cache-Control':'private, no-store'}});
 } catch(error){console.error('PDF conversation failed',{provider,model,mode,errorName:error instanceof Error?error.name:'Error'});return Response.json({error:error instanceof Error&&error.name==='TimeoutError'?'The request timed out.':'Could not answer the question. Check the selected model and provider.'},{status:502});}
 finally {if(temporary)await deleteContextFromProvider(provider as ContextProvider,temporary).catch(()=>console.error('Could not delete temporary PDF pages',{provider}));}
}
