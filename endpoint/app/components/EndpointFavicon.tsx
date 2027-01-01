'use client';
import { useState } from 'react';
import { FiGlobe } from 'react-icons/fi';

export default function EndpointFavicon({domain}:{domain:string}) {
 const [failed,setFailed]=useState(false);
 return <span className="endpoint-favicon" aria-hidden="true">
  {failed||domain==='localhost'?<FiGlobe className="endpoint-favicon-placeholder"/>:<img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`} alt="" referrerPolicy="no-referrer" loading="lazy" onError={()=>setFailed(true)}/>}
 </span>;
}
