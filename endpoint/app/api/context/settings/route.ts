import {isAdmin} from '../../../../lib/auth';
import {pool} from '../../../../lib/db';
import {available, type Provider} from '../../../../lib/providers';

export async function GET(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 const {rows}=await pool.query('SELECT provider,model,use_override AS "useOverride",threshold_percent AS "thresholdPercent",detailed FROM uml_context_auto_map WHERE id=1');
 return Response.json({autoMap:rows[0]??null},{headers:{'Cache-Control':'private, no-store'}});
}
export async function PUT(req:Request) {
 if(!await isAdmin(req.headers))return Response.json({error:'Unauthorized'},{status:401});
 let body:unknown;try{body=await req.json()}catch{return Response.json({error:'Invalid request'},{status:400})}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='autoMap'))return Response.json({error:'Invalid setting'},{status:400});
 const setting=(body as {autoMap?:unknown}).autoMap;
 if(setting===null){await pool.query('DELETE FROM uml_context_auto_map WHERE id=1');return Response.json({autoMap:null})}
 if(!setting||typeof setting!=='object'||Array.isArray(setting))return Response.json({error:'Choose a configured text model.'},{status:400});
 const {provider,model,useOverride=false,thresholdPercent=null,detailed=false}=setting as {provider?:unknown;model?:unknown;useOverride?:unknown;thresholdPercent?:unknown;detailed?:unknown};
 if(typeof detailed!=='boolean'||typeof useOverride!=='boolean'||(thresholdPercent!==null&&(!Number.isInteger(thresholdPercent)||Number(thresholdPercent)<0||Number(thresholdPercent)>100))||(!useOverride&&thresholdPercent!==null))return Response.json({error:'Choose a valid override and threshold between 0 and 100 percent.'},{status:400});
 if(typeof provider!=='string'||!['openai','anthropic','gemini'].includes(provider)||typeof model!=='string'||!model.trim()||model.length>200||!available(provider as Provider))return Response.json({error:'Choose an available text model.'},{status:400});
 const saved=await pool.query(`INSERT INTO uml_context_auto_map(id,provider,model,use_override,threshold_percent,detailed) SELECT 1,provider,model,$3,$4,$5 FROM uml_models WHERE provider=$1 AND model=$2 AND kind='text' ON CONFLICT(id) DO UPDATE SET provider=EXCLUDED.provider,model=EXCLUDED.model,use_override=EXCLUDED.use_override,threshold_percent=EXCLUDED.threshold_percent,detailed=EXCLUDED.detailed RETURNING provider,model,use_override AS "useOverride",threshold_percent AS "thresholdPercent",detailed`,[provider,model,useOverride,thresholdPercent,detailed]);
 if(!saved.rowCount)return Response.json({error:'Choose a configured text model.'},{status:400});
 return Response.json({autoMap:saved.rows[0]});
}
