'use client';

import { useState } from 'react';
import { FiMenu, FiX } from 'react-icons/fi';

export default function NavLinks({ home = false, current = false }: { home?: boolean; current?: boolean }) {
 const [open, setOpen] = useState(false);
 return <div className="nav-menu">
  <button className="nav-toggle" type="button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="navigation-links" onClick={() => setOpen(!open)} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>{open ? <FiX aria-hidden="true"/> : <FiMenu aria-hidden="true"/>}</button>
  <div id="navigation-links" className={`navlinks${open ? ' navlinks-open' : ''}`} onKeyDown={event => { if (event.key === 'Escape') { setOpen(false); event.currentTarget.previousElementSibling instanceof HTMLElement && event.currentTarget.previousElementSibling.focus(); } }}>
   <a href="/get-started" aria-current={current ? 'page' : undefined} onClick={() => setOpen(false)}>Get started</a><a href={home ? '#how' : '/#how'} onClick={() => setOpen(false)}>How it works</a><a href={home ? '#docs' : '/#docs'} onClick={() => setOpen(false)}>Documentation</a>
  </div>
 </div>;
}
