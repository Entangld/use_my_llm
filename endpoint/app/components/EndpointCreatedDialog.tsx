'use client';

import { useEffect, useRef, useState } from 'react';
import { IoCheckmarkOutline, IoCopyOutline } from 'react-icons/io5';

export default function EndpointCreatedDialog({baseUrl,apiKey,onClose}:{baseUrl:string;apiKey:string;onClose:()=>void}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const [copied,setCopied]=useState<'url'|'key'|null>(null);
 useEffect(()=>{dialog.current?.showModal()},[]);
 async function copy(value:string,field:'url'|'key') {
  try {await navigator.clipboard.writeText(value);setCopied(field)}
  catch {window.alert('Could not copy to the clipboard. Please select and copy the value manually.')}
 }
 return <dialog ref={dialog} className="model-test-dialog" onClose={onClose} aria-labelledby="endpoint-created-title">
  <div className="model-test-content">
   <div className="flex items-center justify-between gap-4"><h2 id="endpoint-created-title">Endpoint created</h2><button type="button" className="model-test-close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button></div>
   <p className="console-muted mt-2">Save your API key now. It will not be shown again.</p>
   {([['url','Endpoint base URL',baseUrl],['key','API key',apiKey]] as const).map(([field,label,value])=><div className="mt-4" key={field}>
    <strong>{label}</strong>
    <div className="created-value"><code>{value}</code><button type="button" className="created-copy" aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={()=>void copy(value,field)}>{copied===field?<IoCheckmarkOutline aria-hidden="true"/>:<IoCopyOutline aria-hidden="true"/>}</button></div>
   </div>)}
   <span className="sr-only" role="status">{copied ? `${copied==='url'?'Endpoint base URL':'API key'} copied` : ''}</span>
   <p className="mt-4"><a className="link" href={'https://usemyllm.dev/test?base='+encodeURIComponent(baseUrl)} target="_blank" rel="noopener noreferrer">Test this endpoint</a></p>
   <p className="console-muted text-sm mt-2">The tester must be allowed by this endpoint’s hostname. Its terms-violation test may revoke the key.</p>
  </div>
 </dialog>;
}
