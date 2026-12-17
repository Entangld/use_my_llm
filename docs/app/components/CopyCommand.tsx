'use client';

import { useState } from 'react';
import { IoCopyOutline } from 'react-icons/io5';

function highlightJavaScript(code: string) {
 const tokens = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|from|const|let|if|else|throw|new|await|return|true|false)\b|\b\d+\b)/g;
 return code.split(tokens).map((part, index) => {
  let kind = '';
  if (/^\/\//.test(part) || /^\/\*/.test(part)) kind = 'comment';
  else if (/^["'`]/.test(part)) kind = 'string';
  else if (/^(?:import|from|const|let|if|else|throw|new|await|return|true|false)$/.test(part)) kind = 'keyword';
  else if (/^\d+$/.test(part)) kind = 'number';
  return kind ? <span className={`syntax-${kind}`} key={index}>{part}</span> : part;
 });
}

export default function CopyCommand({ command, language, wrap = false }: { command: string; language?: 'javascript'; wrap?: boolean }) {
 const [status, setStatus] = useState('');

 async function copy() {
  try {
   await navigator.clipboard.writeText(command);
   setStatus('Copied');
  } catch {
   setStatus('Copy failed — select the command manually');
  }
 }

 return <div className={`copy-command${wrap ? ' copy-command-wrap' : ''}`}><div className={`copy-command-box${command.includes('\n') ? ' copy-command-multiline' : ''}`}><pre><code>{language === 'javascript' ? highlightJavaScript(command) : command}</code></pre><button type="button" onClick={copy} aria-label={language ? 'Copy code' : wrap ? 'Copy text' : 'Copy command'}><IoCopyOutline aria-hidden="true"/></button></div><span className="copy-status" role="status">{status}</span></div>;
}
