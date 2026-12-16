'use client';

import { useState } from 'react';
import { FiGithub, FiMenu, FiX } from 'react-icons/fi';

export default function NavLinks({ current = false, tester = false, how = false, developers = false }: { current?: boolean; tester?: boolean; how?: boolean; developers?: boolean }) {
 const [open, setOpen] = useState(false);
 return <div className="nav-menu">
  <button className="nav-toggle" type="button" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={open} aria-controls="navigation-links" onClick={() => setOpen(!open)} onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>{open ? <FiX aria-hidden="true"/> : <FiMenu aria-hidden="true"/>}</button>
  <div id="navigation-links" className={`navlinks${open ? ' navlinks-open' : ''}`} onKeyDown={event => { if (event.key === 'Escape') { setOpen(false); event.currentTarget.previousElementSibling instanceof HTMLElement && event.currentTarget.previousElementSibling.focus(); } }}>
   <a href="/get-started" aria-current={current ? 'page' : undefined} onClick={() => setOpen(false)}>Get started</a><a href="/how-it-works" aria-current={how ? 'page' : undefined} onClick={() => setOpen(false)}>How it works</a><a href="/test" aria-current={tester ? 'page' : undefined} onClick={() => setOpen(false)}>Endpoint tester</a><a href="/developers" aria-current={developers ? 'page' : undefined} onClick={() => setOpen(false)}>Developers</a><a className="nav-github" href="https://github.com/Entangld/use_my_llm" onClick={() => setOpen(false)}><FiGithub aria-hidden="true"/> GitHub</a>
  </div>
 </div>;
}
