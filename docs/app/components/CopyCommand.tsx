'use client';

import { useState } from 'react';
import { IoCopyOutline } from 'react-icons/io5';

export default function CopyCommand({ command }: { command: string }) {
 const [status, setStatus] = useState('');

 async function copy() {
  try {
   await navigator.clipboard.writeText(command);
   setStatus('Copied');
  } catch {
   setStatus('Copy failed — select the command manually');
  }
 }

 return <div className="copy-command"><div className={`copy-command-box${command.includes('\n') ? ' copy-command-multiline' : ''}`}><pre><code>{command}</code></pre><button type="button" onClick={copy} aria-label={`Copy command: ${command}`}><IoCopyOutline aria-hidden="true"/></button></div><span className="copy-status" role="status">{status}</span></div>;
}
