'use client';
import { useEffect, useState } from 'react';
import { createAuthClient } from 'better-auth/react';
import ConsoleHeader from '../components/ConsoleHeader';
import ModelCatalog, { type CatalogModel } from '../components/ModelCatalog';

const client=createAuthClient();
type Provider='openai'|'anthropic'|'gemini';
export default function ModelsPage() {
 const {data:session,isPending}=client.useSession();
 const [models,setModels]=useState<CatalogModel[]>([]),[availability,setAvailability]=useState<Record<string,boolean>>({}),[initialProvider,setInitialProvider]=useState<Provider|undefined>(),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [initialTab,setInitialTab]=useState<'available'|'add'>('available');
 async function load() {
  try {const [modelResponse,settingsResponse]=await Promise.all([fetch('/api/models'),fetch('/api/settings')]);if(!modelResponse.ok||!settingsResponse.ok)throw Error();const [modelData,settings]=await Promise.all([modelResponse.json(),settingsResponse.json()]);setModels(modelData);setAvailability(settings.availability);setError('')}
  catch {setError('Could not load models. Check your connection and database configuration.')}
  finally {setLoading(false)}
 }
 useEffect(()=>{if(!session)return;const params=new URLSearchParams(window.location.search),selected=params.get('provider');if(selected==='openai'||selected==='anthropic'||selected==='gemini')setInitialProvider(selected);if(params.get('tab')==='add')setInitialTab('add');void load()},[session]);
 return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10"><ConsoleHeader signedIn={!!session}/>{isPending?<p className="py-10">Loading…</p>:!session?<p className="py-10">Please <a className="activity-link" href="/">sign in</a> to manage models.</p>:<><div className="py-12"><p className="console-accent uppercase tracking-widest text-xs font-bold">Private workspace</p><h1 className="console-page-title mt-3">Your <span>models.</span></h1><p className="console-muted mt-3">Add, test and manage pricing for models from your configured providers.</p></div>{loading?<p>Loading models…</p>:error?<p className="console-error" role="alert">{error}</p>:<ModelCatalog models={models} availability={availability} onChanged={load} initialProvider={initialProvider} initialTab={initialTab}/>}</>}</main>;
}
