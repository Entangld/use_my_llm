export type CacheWriteField = { key:'cacheWrite5mPrice'|'cacheWrite1hPrice'|'cacheWrite30mPrice'|'cacheWrite12hPrice'; label:string };
const providerFields:Record<string,CacheWriteField[]>={
 anthropic:[{key:'cacheWrite5mPrice',label:'Cache write · 5 minutes'},{key:'cacheWrite1hPrice',label:'Cache write · 1 hour'}],
 openai:[{key:'cacheWrite30mPrice',label:'Cache write · 30 minutes'},{key:'cacheWrite12hPrice',label:'Cache write · 12 hours'}],
 gemini:[{key:'cacheWrite5mPrice',label:'Cache write · 5 minutes'}],
};
export function cacheWriteFields(provider:string):CacheWriteField[] {return providerFields[provider]??[];}
