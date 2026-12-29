export const CHUNK_SIZE = 1024 * 1024;
// OpenAI's Responses API accepts less than 50 MB of files in one request.
export const MAX_FILE_SIZE = 49_999_999;
export const CONTEXT_PROVIDERS = ['openai', 'anthropic', 'gemini'] as const;
export type ContextProvider = typeof CONTEXT_PROVIDERS[number];

export function validFilename(value: unknown): value is string {
 return typeof value === 'string' && value.length > 0 && value.length <= 255 && /\.pdf$/i.test(value) && !/[\x00-\x1f\x7f/\\]/.test(value);
}

export function uniqueFilename(filename:string, existing:Iterable<string>):string {
 const names=new Set(existing);
 if(!names.has(filename))return filename;
 const extension=filename.slice(-4),base=filename.slice(0,-4);
 for(let index=2;;index++) {
  const suffix=` (${index})`;
  const candidate=base.slice(0,255-extension.length-suffix.length)+suffix+extension;
  if(!names.has(candidate))return candidate;
 }
}

// Earlier uploads could share a filename. Give those entries distinct labels
// without changing their stored names or existing provider references.
export function displayUniqueFilenames<T extends {id:string;filename:string;created_at:string|Date}>(files:T[]):T[] {
 const reserved=new Set(files.map(file=>file.filename)),seen=new Set<string>();
 const labels=new Map<string,string>();
 for(const file of [...files].sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime()||a.id.localeCompare(b.id))) {
  if(!seen.has(file.filename)){seen.add(file.filename);labels.set(file.id,file.filename);continue;}
  const label=uniqueFilename(file.filename,reserved);reserved.add(label);labels.set(file.id,label);
 }
 return files.map(file=>({...file,filename:labels.get(file.id)!}));
}

export function validChunk(bytes: Buffer, index: unknown, size: number): boolean {
 if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= Math.ceil(size / CHUNK_SIZE)) return false;
 const expected = Math.min(CHUNK_SIZE, size - index * CHUNK_SIZE);
 if (bytes.length !== expected) return false;
 if (index === 0 && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return false;
 return true;
}
