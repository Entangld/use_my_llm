'use client';

import { useEffect, useState } from 'react';
import { createAuthClient } from 'better-auth/react';
import { FiFileText, FiUpload } from 'react-icons/fi';
import ConsoleHeader from '../components/ConsoleHeader';

const client = createAuthClient();
const chunkSize = 1024 * 1024;
const providers = ['openai', 'anthropic', 'gemini'] as const;
type Provider = typeof providers[number];
type StoredFile = { id: string; filename: string; size_bytes: number; status: 'uploading' | 'ready'; providers: { provider: Provider; fileId: string; expiresAt: string | null }[] };
const labels: Record<Provider, string> = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' };

async function request(url: string, options?: RequestInit) {
 const response = await fetch(url, options);
 const body = await response.json().catch(() => ({}));
 if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'The request failed. Please try again.');
 return body;
}

export default function ContextPage() {
 const { data: session, isPending } = client.useSession();
 const [files, setFiles] = useState<StoredFile[]>([]);
 const [availability, setAvailability] = useState<Record<string, boolean>>({});
 const [selected, setSelected] = useState<File | null>(null);
 const [loading, setLoading] = useState(true);
 const [busy, setBusy] = useState(false);
 const [progress, setProgress] = useState('');
 const [error, setError] = useState('');

 async function load() {
  const data = await request('/api/context', { cache: 'no-store' });
  setFiles(data.files); setAvailability(data.availability);
 }
 useEffect(() => {
  if (!session) return;
  let active = true;
  request('/api/context', { cache: 'no-store' }).then(data => { if (active) { setFiles(data.files); setAvailability(data.availability); } }).catch(() => { if (active) setError('Could not load context files.'); }).finally(() => { if (active) setLoading(false); });
  return () => { active = false; };
 }, [session]);

 async function sync(id: string) {
  const failures: string[] = [];
  for (const provider of providers) {
   if (!availability[provider]) continue;
   setProgress(`Uploading to ${labels[provider]}…`);
   try { await request(`/api/context/${id}/providers/${provider}`, { method: 'POST' }); }
   catch (cause) { failures.push(`${labels[provider]}: ${cause instanceof Error ? cause.message : 'Upload failed'}`); }
  }
  return failures;
 }

 async function upload(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!selected) return;
  if (!selected.name.toLowerCase().endsWith('.pdf') || selected.size < 5 || selected.size >= 50_000_000) { setError('Choose a PDF smaller than 50 MB.'); return; }
  setBusy(true); setError(''); setProgress('Preparing upload…');
  try {
   const { id } = await request('/api/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: selected.name, size: selected.size }) });
   const count = Math.ceil(selected.size / chunkSize);
   for (let index = 0; index < count; index++) {
    setProgress(`Uploading chunk ${index + 1} of ${count}…`);
    const chunk = selected.slice(index * chunkSize, (index + 1) * chunkSize);
    await request(`/api/context/${id}/chunks?index=${index}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: chunk });
   }
   await request(`/api/context/${id}/complete`, { method: 'POST' });
   const failures = await sync(id);
   setSelected(null); form.reset();
   await load();
   setProgress(failures.length ? 'The PDF was saved. Some provider uploads need attention.' : 'PDF uploaded.');
   if (failures.length) setError(failures.join(' '));
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : 'Could not upload the PDF.');
   setProgress('');
   try { await load(); } catch { /* Keep the upload error visible. */ }
  } finally { setBusy(false); }
 }

 async function syncFile(id: string) {
  setBusy(true); setError(''); setProgress('Checking providers…');
  try {
   const failures = await sync(id);
   await load();
   setProgress(failures.length ? 'Some provider uploads need attention.' : 'Configured providers are up to date.');
   if (failures.length) setError(failures.join(' '));
  } catch { setError('Could not refresh context files.'); setProgress(''); }
  finally { setBusy(false); }
 }

 async function removeFile(file: StoredFile) {
  if (!window.confirm(file.status === 'ready' ? `Delete ${file.filename} from your database and its uploaded provider accounts?` : 'Remove this incomplete upload and its saved chunks?')) return;
  setBusy(true); setError('');
  try { await request(`/api/context/${file.id}`, { method: 'DELETE' }); await load(); setProgress('File deleted.'); }
  catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove the upload.'); try { await load(); } catch { /* Keep the deletion error visible. */ } }
  finally { setBusy(false); }
 }

 return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10"><ConsoleHeader signedIn={!!session}/>{isPending ? <p className="py-10">Loading…</p> : !session ? <p className="py-10">Please <a className="activity-link" href="/">sign in</a> to manage context.</p> : <>
  <div className="py-12"><p className="console-accent uppercase tracking-widest text-xs font-bold">Private workspace</p><h1 className="console-page-title mt-3">Your <span>context.</span></h1><p className="console-muted mt-3">Upload PDFs and keep a copy ready for your model providers.</p></div>
  <section className="card console-card border mb-6"><div className="card-body"><h2 className="card-title"><FiUpload aria-hidden="true"/> Upload a PDF</h2><p className="console-muted">PDFs smaller than 50 MB are stored in your database and uploaded to every configured OpenAI, Anthropic and Gemini account. Provider storage and usage terms apply. Files are not yet attached to inference requests.</p>
   <form onSubmit={upload} className="context-upload-form mt-4">
    <label className={`context-file-picker${busy ? ' is-disabled' : ''}`} htmlFor="context-pdf">
     <input id="context-pdf" className="context-file-input" type="file" accept=".pdf,application/pdf" required disabled={busy} aria-describedby="context-file-hint" onChange={event => setSelected(event.target.files?.[0] ?? null)}/>
     <span className="context-file-icon"><FiFileText aria-hidden="true"/></span>
     <span className="context-file-details"><strong>{selected ? selected.name : 'Choose a PDF'}</strong><span id="context-file-hint">{selected ? `${(selected.size / 1024 / 1024).toFixed(2)} MB selected` : 'PDF files smaller than 50 MB'}</span></span>
     <span className="context-file-action" aria-hidden="true">{selected ? 'Change file' : 'Browse files'}</span>
    </label>
    <button className="btn console-primary context-upload-button" disabled={busy || !selected}>Upload PDF</button>
   </form>
   {progress && <p role="status" className="console-muted mt-3">{progress}</p>}{error && <p role="alert" className="console-error mt-3">{error}</p>}
  </div></section>
  <section className="card console-card border"><div className="card-body"><h2 className="card-title"><FiFileText aria-hidden="true"/> Context files</h2>{loading ? <p>Loading files…</p> : !files.length ? <p className="console-muted">No PDFs uploaded yet.</p> : <div className="grid gap-4 mt-4">{files.map(file => <article className="console-surface rounded-xl p-4" key={file.id}><h3 className="font-bold">{file.filename}</h3><p className="console-muted">{(file.size_bytes / 1024 / 1024).toFixed(2)} MB · {file.status === 'ready' ? 'Saved in database' : 'Incomplete upload'}</p>{file.status === 'ready' && <><ul className="mt-3">{providers.map(provider => { const item = file.providers.find(entry => entry.provider === provider); const expired = item?.expiresAt && new Date(item.expiresAt).getTime() <= Date.now(); return <li key={provider}><strong>{labels[provider]}</strong>{': '}{item && !expired ? <>Uploaded <span className="console-muted">({item.fileId})</span></> : !availability[provider] ? 'Not configured' : expired ? 'Expired — upload again' : 'Not uploaded'}</li>; })}</ul><button type="button" className="btn console-primary mt-4" disabled={busy || !providers.some(provider => availability[provider])} onClick={() => void syncFile(file.id)}>Upload to configured providers</button><p className="console-muted mt-2">Gemini files expire. Use this button to upload an expired or missing provider copy again.</p></>}<button type="button" className="btn mt-3" disabled={busy} onClick={() => void removeFile(file)}>{file.status === 'ready' ? 'Delete PDF' : 'Remove incomplete upload'}</button></article>)}</div>}</div></section>
 </>}</main>;
}
