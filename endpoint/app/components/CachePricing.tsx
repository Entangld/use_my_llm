'use client';

import { cacheWriteFields } from '../../lib/cache-pricing-fields';

export type CachePricingValues = { cacheReadPrice:string; cacheWrite5mPrice:string; cacheWrite1hPrice:string; cacheWrite30mPrice:string; cacheWrite12hPrice:string };
export const emptyCachePricing = ():CachePricingValues => ({cacheReadPrice:'',cacheWrite5mPrice:'',cacheWrite1hPrice:'',cacheWrite30mPrice:'',cacheWrite12hPrice:''});
export function cachePricingPayload(values:CachePricingValues) {return Object.fromEntries(Object.entries(values).map(([key,value])=>[key,value===''?null:Number(value)]));}
export default function CachePricing({provider,value,onChange}:{provider:string;value:CachePricingValues;onChange:(value:CachePricingValues)=>void}) {
 const visible:Array<[keyof CachePricingValues,string]>=[['cacheReadPrice','Cached input / cache read'],...cacheWriteFields(provider).map(({key,label}):[keyof CachePricingValues,string]=>[key,label])];
 return <fieldset className="border console-border rounded-xl p-4 grid gap-3"><legend className="font-semibold px-1">Cached token pricing</legend>
  <p className="console-muted text-sm">Rates are USD per million tokens. Leave a field blank if unknown; enter 0 only when the rate is free.</p>
  {visible.map(([key,label])=><label key={key}>{label} (USD / million tokens)<input className="input input-bordered w-full mt-1" type="number" min="0" max="1000000" step="any" value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})} placeholder="Unknown" /></label>)}
  <p className="console-muted text-sm">Rates can vary by cache duration, token modality, context size, and provider. Cache storage charges may be separate.</p>
 </fieldset>;
}
