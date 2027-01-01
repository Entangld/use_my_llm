import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { pool } from './db';
export const digest = (s:string) => createHash('sha256').update(s).digest('hex');
export const key = () => 'uml_' + randomBytes(32).toString('base64url');
export const newId = (domain:string) => domain.replaceAll('.', '_') + '_' + randomUUID();
export function validDomain(domain:string) {return domain === 'localhost' || (domain.length <= 253 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(domain))}
export function normalizeDomain(domain:string) {return domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '').replace(/\.$/, '')}
export function domainVariants(domain:string) {
 if(domain==='localhost')return [domain];
 return domain.startsWith('www.') ? [domain,domain.slice(4)] : [domain,'www.'+domain];
}
export function originAllowed(origin:string,domain:string) {
 try {const parsed=new URL(origin);return ['http:','https:'].includes(parsed.protocol)&&domainVariants(domain).includes(parsed.hostname)} catch{return false}
}
export async function authorize(id:string, req:Request, includePaused=false) {
 const token=req.headers.get('authorization') || '';
 if(!token.startsWith('Bearer ')) return null;
 const {rows}=await pool.query('SELECT id,domain,revoked,paused,revoke_on_violation,terms,terms_version,execution_provider,execution_model,structured_outputs,web_search,image_provider,image_model,file_access FROM uml_endpoints WHERE id=$1 AND key_hash=$2 AND revoked=false',[id,digest(token.slice(7))]);
 const endpoint=rows[0]; if(!endpoint) return null;
 const origin=req.headers.get('origin');
 if(origin&&!originAllowed(origin,endpoint.domain)) return null;
 if(endpoint.paused&&!includePaused)return null;
 return endpoint as {id:string,domain:string,paused:boolean,revoke_on_violation:boolean,terms:string|null,terms_version:number|null,execution_provider:'openai'|'ollama'|'anthropic'|'gemini'|null,execution_model:string|null,structured_outputs:boolean|null,web_search:boolean|null,image_provider:'openai'|'gemini'|null,image_model:string|null,file_access:'none'|'all'|'selected'};
}
export function cors(req:Request): Record<string,string>{ const origin=req.headers.get('origin'); return origin ? {'Access-Control-Allow-Origin':origin,'Vary':'Origin'} : {} }
