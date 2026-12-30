import { randomUUID } from 'node:crypto';
import {pool} from './db';
import {normalizeUsage,estimateUsage} from './model-usage';
import type {FileMapUsage} from './file-map-usage';
export type UsageEstimate={estimatedCost:number|null;complete:boolean;notes:string[]};
type Context={provider:string;model:string;operation:string;logId?:string;search?:boolean;kind?:'text'|'image';onEstimate?:(estimate:UsageEstimate)=>void;fileMapUsage?:FileMapUsage[]};
export async function beginUsage(context:Context) {
 const id=randomUUID();
 try {
  const {rows}=await pool.query('SELECT long_context_pricing AS "longContextPricing",input_price::float8 AS "inputPrice",output_price::float8 AS "outputPrice",cache_read_price::float8 AS "cacheReadPrice",cache_write_5m_price::float8 AS "cacheWrite5mPrice",cache_write_1h_price::float8 AS "cacheWrite1hPrice",cache_write_30m_price::float8 AS "cacheWrite30mPrice",cache_write_12h_price::float8 AS "cacheWrite12hPrice",reasoning_supported AS "reasoningSupported",reasoning_pricing AS "reasoningPricing",reasoning_price::float8 AS "reasoningPrice",web_search_price::float8 AS "webSearchPrice",web_search_unit AS "webSearchUnit" FROM uml_models WHERE provider=$1 AND model=$2',[context.provider,context.model]);
  const snapshot=rows[0]??null;
  await pool.query('INSERT INTO uml_model_usage(id,log_id,operation,provider,model,price_snapshot,file_map_usage,request_kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,context.logId??null,context.operation,context.provider,context.model,snapshot?JSON.stringify(snapshot):null,context.fileMapUsage?.length?JSON.stringify(context.fileMapUsage):null,context.kind??'text']);
  let recorded=false;
  return {
   async record(raw:unknown) {if(recorded)return;try{const usage=normalizeUsage(context.provider,raw,!!context.search,context.kind);const estimate=estimateUsage(usage,snapshot,context.provider);await pool.query("UPDATE uml_model_usage SET status='reported',completed_at=now(),input_tokens=$2,output_tokens=$3,reasoning_tokens=$4,search_calls=$5,search_queries=$6,estimated_cost=$7,estimate_complete=$8,estimate_notes=$9,cache_read_tokens=$10,cache_write_5m_tokens=$11,cache_write_1h_tokens=$12,cache_write_30m_tokens=$13,cache_write_12h_tokens=$14 WHERE id=$1",[id,usage.inputTokens,usage.outputTokens,usage.reasoningTokens,usage.searchCalls,usage.searchQueries,estimate.estimatedCost,estimate.complete,estimate.notes,usage.cacheReadTokens,usage.cacheWrite5mTokens,usage.cacheWrite1hTokens,usage.cacheWrite30mTokens,usage.cacheWrite12hTokens]);recorded=true;context.onEstimate?.(estimate);}catch{console.error('Could not record model usage',{id,operation:context.operation});}},
   async unavailable(){if(recorded)return;recorded=true;try{await pool.query("UPDATE uml_model_usage SET status='unavailable',completed_at=now(),estimate_notes=ARRAY['Provider usage was not received.'] WHERE id=$1",[id]);}catch{console.error('Could not update model usage',{id,operation:context.operation});}},
  };
 } catch {console.error('Could not begin model usage tracking',{operation:context.operation,provider:context.provider});return {record:async(_raw:unknown)=>{},unavailable:async()=>{}};}
}
export async function withTrackedUsage<T>(context:Context, run:(record:(raw:unknown)=>Promise<void>)=>Promise<T>):Promise<T> {
 const tracking=await beginUsage(context);
 try {return await run(raw=>tracking.record(raw));} finally {await tracking.unavailable();}
}
