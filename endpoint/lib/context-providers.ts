import type { ContextProvider } from './context-files';

type ProviderFile = { fileId: string; uri: string | null; expiresAt: string | null };

function fileId(value: unknown): string {
 if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(value)) throw new Error('Provider returned an invalid file ID');
 return value;
}

export async function uploadContextToProvider(provider: ContextProvider, filename: string, data: Buffer): Promise<ProviderFile> {
 const signal = AbortSignal.timeout(180_000);
 if (provider === 'gemini') {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('Provider is not configured');
  const start = await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
   method: 'POST', redirect: 'error', signal,
   headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(data.length), 'X-Goog-Upload-Header-Content-Type': 'application/pdf' },
   body: JSON.stringify({ file: { display_name: filename } }),
  });
  if (!start.ok) throw new Error(`Gemini upload could not start (HTTP ${start.status})`);
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('Gemini did not return an upload URL');
  const parsed = new URL(uploadUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'generativelanguage.googleapis.com' || parsed.username || parsed.password) throw new Error('Gemini returned an invalid upload URL');
  const upload = await fetch(uploadUrl, { method: 'POST', redirect: 'error', signal, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/pdf', 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: new Uint8Array(data) });
  if (!upload.ok) throw new Error(`Gemini upload failed (HTTP ${upload.status})`);
  const result = await upload.json();
  const name = result?.file?.name;
  if (typeof name !== 'string' || !/^files\/[A-Za-z0-9_-]{1,255}$/.test(name)) throw new Error('Gemini returned an invalid file ID');
  const uri = result?.file?.uri;
  if (typeof uri !== 'string' || !/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/files\/[A-Za-z0-9_-]+$/.test(uri)) throw new Error('Gemini returned an invalid file URI');
  const expiration = result?.file?.expirationTime;
  const expiresAt = typeof expiration === 'string' && Number.isFinite(Date.parse(expiration)) ? new Date(expiration).toISOString() : new Date(Date.now() + 47 * 60 * 60 * 1000).toISOString();
  return { fileId: name, uri, expiresAt };
 }
 const openai = provider === 'openai';
 const key = openai ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
 if (!key) throw new Error('Provider is not configured');
 const form = new FormData();
 form.append('file', new Blob([new Uint8Array(data)], { type: 'application/pdf' }), filename);
 if (openai) form.append('purpose', 'user_data');
 const response = await fetch(openai ? 'https://api.openai.com/v1/files' : 'https://api.anthropic.com/v1/files', {
  method: 'POST', redirect: 'error', signal,
  headers: openai ? { Authorization: `Bearer ${key}` } : { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'files-api-2025-04-14' },
  body: form,
 });
 if (!response.ok) throw new Error(`${openai ? 'OpenAI' : 'Anthropic'} upload failed (HTTP ${response.status})`);
 const result = await response.json();
 return { fileId: fileId(result?.id), uri: null, expiresAt: null };
}

export async function deleteContextFromProvider(provider: ContextProvider, id: string): Promise<void> {
 const { url, headers } = providerFileRequest(provider, id);
 const response = await fetch(url, { method: 'DELETE', headers, redirect: 'error', signal: AbortSignal.timeout(30_000) });
 if (!response.ok && response.status !== 404) throw new Error('Provider deletion failed');
}

export async function contextFileExists(provider: ContextProvider, id: string): Promise<boolean> {
 const { url, headers } = providerFileRequest(provider, id);
 const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30_000) });
 if (response.status === 404) return false;
 if (!response.ok) throw new Error('Could not check provider file');
 return true;
}

function providerFileRequest(provider: ContextProvider, id: string): { url: string; headers: Record<string, string> } {
 let url: string;
 let headers: Record<string, string>;
 if (provider === 'gemini') {
  if (!/^files\/[A-Za-z0-9_-]{1,255}$/.test(id) || !process.env.GEMINI_API_KEY) throw new Error('Gemini is not configured or has an invalid file ID');
  url = `https://generativelanguage.googleapis.com/v1beta/files/${encodeURIComponent(id.slice(6))}`;
  headers = { 'x-goog-api-key': process.env.GEMINI_API_KEY };
 } else {
  fileId(id);
  const key = provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Provider is not configured');
  url = `${provider === 'openai' ? 'https://api.openai.com' : 'https://api.anthropic.com'}/v1/files/${encodeURIComponent(id)}`;
  headers = provider === 'openai' ? { Authorization: `Bearer ${key}` } : { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'files-api-2025-04-14' };
 }
 return { url, headers };
}
