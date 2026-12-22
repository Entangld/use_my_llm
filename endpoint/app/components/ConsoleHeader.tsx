'use client';
import { createAuthClient } from 'better-auth/react';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { FiLogOut, FiMenu, FiX } from 'react-icons/fi';
import AnnouncementBanner from './AnnouncementBanner';
const client = createAuthClient();
export default function ConsoleHeader({ signedIn }: { signedIn: boolean }) {
 const [open,setOpen]=useState(false);
 const pathname=usePathname();
 return <><header className="console-header flex items-center gap-4"><a href="/" className="console-brand"><img src="/logo-shared.svg" alt="Use My LLM" width="200" height="67"/></a>{signedIn && <div className="console-navigation"><button className="console-menu-toggle" type="button" aria-label={open?'Close navigation menu':'Open navigation menu'} aria-expanded={open} aria-controls="console-nav-links" onClick={()=>setOpen(!open)} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>{open?<FiX/>:<FiMenu/>}</button><nav id="console-nav-links" className={`console-nav${open?' console-nav-open':''}`} aria-label="Console navigation" onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);(e.currentTarget.previousElementSibling as HTMLElement | null)?.focus()}}}><a href="/" aria-current={pathname==='/'?'page':undefined}>Console</a><a href="/models" aria-current={pathname==='/models'?'page':undefined}>Models</a><a href="/context" aria-current={pathname==='/context'?'page':undefined}>Context</a><a href="/activity" aria-current={pathname==='/activity'?'page':undefined}>Activity</a><a href="/update" aria-current={pathname==='/update'?'page':undefined}>Update</a><a href="https://usemyllm.dev">Docs</a><button className="console-signout" onClick={()=>client.signOut({fetchOptions:{onSuccess:()=>{window.location.href='/';}}})}><FiLogOut/>Sign out</button></nav></div>}</header>{signedIn && <AnnouncementBanner/>}</>;
}
