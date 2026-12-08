'use client';
import { useEffect, useState } from 'react';
import { createAuthClient } from 'better-auth/react';
import ConsoleHeader from '../components/ConsoleHeader';
const client = createAuthClient();
type Log={id:string,endpoint_id:string,domain:string,verdict:string,reason:string,request:unknown,created_at:string,guard_model:string|null,execution_model:string|null,terms_version:number|null,guard_provider:string|null,execution_provider:string|null,request_status:string|null,failure_reason:string|null};
function statusColor(status:string|null):string {
 if(status==='allowed'||status==='succeeded') return 'console-success';
 if(status==='violation'||status==='failed') return 'console-error';
 return 'console-muted';
}
function displayRequest(request:unknown):unknown {
 if(!request || typeof request!=='object' || Array.isArray(request)) return request;
 const {model: _model, ...rest}=request as Record<string,unknown>;
 return rest;
}
function ActivityRow({ log: l }: { log: Log }) {
 return <details className="activity-row"><summary><span>{new Date(l.created_at).toLocaleString()}</span><strong>{l.domain}</strong><span className={statusColor(l.request_status)}>{l.request_status ? l.request_status.toUpperCase() : 'NOT RECORDED'}</span></summary><dl className="activity-details">
  <div><dt>Date &amp; time</dt><dd>{new Date(l.created_at).toLocaleString()}</dd></div>
  <div><dt>Domain</dt><dd>{l.domain}</dd></div>
  <div><dt>Verdict</dt><dd><strong className={statusColor(l.verdict)}>{l.verdict.toUpperCase()}</strong><p>{l.reason}</p></dd></div>
  <div><dt>Outcome</dt><dd><strong className={statusColor(l.request_status)}>{l.request_status ? l.request_status.toUpperCase() : 'NOT RECORDED'}</strong>{l.failure_reason && <p className="console-error">{l.failure_reason}</p>}</dd></div>
  <div><dt>Guard model</dt><dd>{l.guard_model ? (l.guard_provider ? l.guard_provider+' / ' : '')+l.guard_model : 'Not used / not recorded'}</dd></div>
  <div><dt>Execution model</dt><dd>{l.execution_model ? (l.execution_provider ? l.execution_provider+' / ' : '')+l.execution_model+' (attempted)' : 'Not used / not recorded'}</dd></div>
  <div><dt>Terms</dt><dd>{l.terms_version != null ? 'Version '+l.terms_version : 'Not recorded'}</dd></div>
  <div className="activity-request"><dt>Request</dt><dd><pre className="console-surface rounded-xl p-4 text-sm">{JSON.stringify(displayRequest(l.request),null,2)}</pre></dd></div>
 </dl></details>;
}

export default function ActivityPage() {
 const {data:session,isPending}=client.useSession();
 const [logs,setLogs]=useState<Log[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 useEffect(()=>{if(!session)return; let cancelled=false; (async()=>{try{const response=await fetch('/api/logs');if(!response.ok)throw new Error();const data=await response.json();if(!cancelled)setLogs(data)}catch{if(!cancelled)setError('Could not load request activity.')}finally{if(!cancelled)setLoading(false)}})();return ()=>{cancelled=true}},[session]);
 return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10"><ConsoleHeader signedIn={!!session}/>{isPending?<p className="py-10">Loading…</p>:!session?<p className="py-10">Please <a className="activity-link" href="/">sign in</a> to view request activity.</p>:<><div className="py-12"><p className="console-accent uppercase tracking-widest text-xs font-bold">Private workspace</p><h1 className="console-page-title mt-3">Request <span>activity.</span></h1><p className="console-muted mt-3">Requests are stored in full and sent to the configured screening provider.</p></div><section className="card console-card border"><div className="card-body">{loading?<p>Loading activity…</p>:error?<p className="console-error" role="alert">{error}</p>:!logs.length?<p className="console-muted">No requests yet.</p>:<div className="activity-list" aria-label="Request activity">{logs.map(l=><ActivityRow key={l.id} log={l}/>)}</div>}</div></section></>}</main>;
}
