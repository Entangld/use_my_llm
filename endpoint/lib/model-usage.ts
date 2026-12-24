export type Usage = {
 inputTokens:number|null; outputTokens:number|null; reasoningTokens:number|null;
 cacheReadTokens:number|null; cacheWrite5mTokens:number|null; cacheWrite1hTokens:number|null; cacheWrite30mTokens:number|null; cacheWrite12hTokens:number|null;
 regularInputTokens:number|null; searchCalls:number|null; searchQueries:number|null; notes:string[];
};
const count=(x:unknown):number|null=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null;
const add=(a:number|null,b:number|null)=>a===null?null:a+(b??0);
export function normalizeUsage(provider:string,raw:any,searchRequested:boolean,kind:'text'|'image'='text'):Usage {
 const notes:string[]=[];let inputTokens:number|null=null,outputTokens:number|null=null,reasoningTokens:number|null=null,regularInputTokens:number|null=null;
 let cacheReadTokens:number|null=null,cacheWrite5mTokens:number|null=null,cacheWrite1hTokens:number|null=null,cacheWrite30mTokens:number|null=null,cacheWrite12hTokens:number|null=null,searchCalls:number|null=searchRequested?null:0,searchQueries:number|null=searchRequested?null:0;
 if(provider==='openai') {
  const u=raw?.usage,detail=u?.input_tokens_details??u?.prompt_tokens_details;inputTokens=count(u?.input_tokens??u?.prompt_tokens);outputTokens=count(u?.output_tokens??u?.completion_tokens);reasoningTokens=count(u?.output_tokens_details?.reasoning_tokens??u?.completion_tokens_details?.reasoning_tokens);
  cacheReadTokens=count(detail?.cached_tokens);const totalWrite=count(detail?.cache_write_tokens);cacheWrite30mTokens=count(detail?.cache_write_tokens_details?.ttl_30m_tokens);cacheWrite12hTokens=count(detail?.cache_write_tokens_details?.ttl_12h_tokens);
  const detailedWrite=cacheWrite30mTokens!==null&&cacheWrite12hTokens!==null?cacheWrite30mTokens+cacheWrite12hTokens:null;
  const effectiveWrite=totalWrite??detailedWrite;
  if(inputTokens!==null && cacheReadTokens!==null){const used=cacheReadTokens+(effectiveWrite??0);if(used<=inputTokens)regularInputTokens=inputTokens-used;else notes.push('Cached token counts exceed reported input tokens.');}
  if(totalWrite!==null && totalWrite!==0 && (detailedWrite===null||detailedWrite!==totalWrite))notes.push('Cache write duration breakdown was not reported.');
  if(totalWrite===null&&detailedWrite===null&&(cacheWrite30mTokens!==null||cacheWrite12hTokens!==null))notes.push('Cache write token total was not reported.');
  if(totalWrite===0){cacheWrite30mTokens=0;cacheWrite12hTokens=0;}
  if(searchRequested){searchCalls=count(raw?.tool_usage?.web_search?.num_requests);if(searchCalls===null&&Array.isArray(raw?.output))searchCalls=raw.output.filter((x:any)=>x?.type==='web_search_call').length;}
 } else if(provider==='anthropic') {
  const u=raw?.usage;regularInputTokens=count(u?.input_tokens);cacheReadTokens=count(u?.cache_read_input_tokens);const writes=count(u?.cache_creation_input_tokens);
  inputTokens=add(add(regularInputTokens,cacheReadTokens),writes);outputTokens=count(u?.output_tokens);cacheWrite5mTokens=count(u?.cache_creation?.ephemeral_5m_input_tokens);cacheWrite1hTokens=count(u?.cache_creation?.ephemeral_1h_input_tokens);
  if(writes===0){cacheWrite5mTokens=0;cacheWrite1hTokens=0;}
  if(writes!==null && writes>0 && (cacheWrite5mTokens===null||cacheWrite1hTokens===null||cacheWrite5mTokens+cacheWrite1hTokens!==writes))notes.push('Cache write duration breakdown was not reported.');
  if(searchRequested)searchCalls=count(u?.server_tool_use?.web_search_requests);
 } else if(provider==='gemini') {
  const u=raw?.usageMetadata;inputTokens=add(count(u?.promptTokenCount),count(u?.toolUsePromptTokenCount));reasoningTokens=count(u?.thoughtsTokenCount);outputTokens=add(count(u?.candidatesTokenCount),reasoningTokens);
  cacheReadTokens=u?count(u.cachedContentTokenCount)??0:null;if(inputTokens!==null&&cacheReadTokens!==null&&cacheReadTokens<=inputTokens)regularInputTokens=inputTokens-cacheReadTokens;
  if(searchRequested){const metadata=raw?.candidates?.map((x:any)=>x?.groundingMetadata).filter(Boolean)??[];if(metadata.some((m:any)=>Array.isArray(m.webSearchQueries)))searchQueries=metadata.flatMap((m:any)=>m.webSearchQueries??[]).filter((q:unknown)=>typeof q==='string'&&q.trim()).length;}
 } else if(provider==='ollama') {inputTokens=count(raw?.prompt_eval_count);regularInputTokens=inputTokens;outputTokens=count(raw?.eval_count);cacheReadTokens=0;}
 if(searchCalls===0)searchQueries=0;
 if(kind==='image')notes.push('Image token rates may vary by modality, size or quality.');
 return {inputTokens,outputTokens,reasoningTokens,regularInputTokens,cacheReadTokens,cacheWrite5mTokens,cacheWrite1hTokens,cacheWrite30mTokens,cacheWrite12hTokens,searchCalls,searchQueries,notes};
}
export function estimateUsage(usage:Usage, price:any,provider?:string) {
 const notes=[...usage.notes];let cost=0,hasCost=false;
 if(!price)notes.push('Model pricing is not configured.');
 if(price && Object.hasOwn(price,'longContextPricing')) {
  const tier=price.longContextPricing;
  if(!tier)notes.push('Context length pricing is not configured.');
  else if(tier.mode==='tier') {
   if(usage.inputTokens===null)notes.push('Input token count is unavailable for context pricing.');
   else if(usage.inputTokens>tier.threshold) {
    const keys=['inputPrice','outputPrice','cacheReadPrice','cacheWrite5mPrice','cacheWrite1hPrice','cacheWrite30mPrice','cacheWrite12hPrice','reasoningPrice'];
    price={...price,...Object.fromEntries(keys.map(key=>[key,tier[key]??null]))};
   }
  }
 }
 function addTokens(tokens:number|null,rate:unknown,label:string,required=true) {if(tokens===null){if(required)notes.push(label+' token usage was not reported.');return}if(tokens===0)return;if(typeof rate!=='number'||!Number.isFinite(rate)){notes.push(label+' price is not configured.');return}cost+=tokens*rate/1_000_000;hasCost=true;}
 addTokens(usage.regularInputTokens,price?.inputPrice,'Regular input');
 addTokens(usage.cacheReadTokens,price?.cacheReadPrice,'Cached input',false);
 if(usage.cacheReadTokens===null&&usage.inputTokens!==null&&provider!=='ollama')notes.push('Cached input usage was not reported.');
 for(const [tokens,rate,label] of [[usage.cacheWrite5mTokens,price?.cacheWrite5mPrice,'5-minute cache write'],[usage.cacheWrite1hTokens,price?.cacheWrite1hPrice,'1-hour cache write'],[usage.cacheWrite30mTokens,price?.cacheWrite30mPrice,'30-minute cache write'],[usage.cacheWrite12hTokens,price?.cacheWrite12hPrice,'12-hour cache write']] as const)addTokens(tokens,rate,label,false);
 if(provider==='gemini'&&price?.cacheWrite5mPrice!=null&&usage.inputTokens!==null)notes.push('Gemini cache-write token counts were not reported.');
 if(provider==='openai'&&(price?.cacheWrite30mPrice!=null||price?.cacheWrite12hPrice!=null)&&usage.inputTokens!==null&&usage.cacheWrite30mTokens===null&&usage.cacheWrite12hTokens===null)notes.push('OpenAI cache-write token counts were not reported.');
 let ordinary=usage.outputTokens;
 if(price?.reasoningPricing==='separate') {
  if(usage.reasoningTokens===null){notes.push('Reasoning token usage was not reported.');ordinary=null;}
  else if(ordinary!==null && usage.reasoningTokens<=ordinary){ordinary-=usage.reasoningTokens;addTokens(usage.reasoningTokens,price.reasoningPrice,'Reasoning');}
  else {notes.push('Reasoning token usage is inconsistent with output.');ordinary=null;}
 } else if((price?.reasoningSupported===true||((usage.reasoningTokens??0)>0)) && price?.reasoningPricing==null)notes.push('Reasoning billing is not configured.');
 addTokens(ordinary,price?.outputPrice,'Output');
 if(usage.searchCalls!==0||usage.searchQueries!==0) {
  const unit=price?.webSearchUnit,searchCount=unit==='calls'?usage.searchCalls:unit==='queries'?usage.searchQueries:null;
  if(searchCount===null)notes.push('Search usage or billing unit was not reported.');
  else if(searchCount>0){if(typeof price?.webSearchPrice==='number'){cost+=searchCount*price.webSearchPrice/1000;hasCost=true;}else notes.push('Web search price is not configured.');}
 }
 if(!hasCost && notes.length===0 && usage.inputTokens!==null && usage.outputTokens!==null)hasCost=true;
 return {estimatedCost:hasCost?Number(cost.toPrecision(15)):null,complete:notes.length===0,notes};
}
