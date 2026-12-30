"use client";

import {useEffect, useState} from "react";
import {useParams, useRouter} from "next/navigation";
import Link from "next/link";
import {createAuthClient} from "better-auth/react";
import {FiActivity, FiCpu, FiFileText, FiKey, FiShield} from "react-icons/fi";
import ConsoleHeader from "../../../components/ConsoleHeader";
import ContextTalkPanel from "../../../components/ContextTalkPanel";

const auth=createAuthClient();
const sections=[
  {id:"endpoints",label:"Endpoints",Icon:FiKey},
  {id:"guard",label:"Guard",Icon:FiShield},
  {id:"context",label:"Context files",Icon:FiFileText},
  {id:"models",label:"Models",Icon:FiCpu},
  {id:"activity",label:"Activity",Icon:FiActivity},
] as const;
type Estimate={provider:string;model:string;estimatedCost:number|null;computing?:boolean};
type File={id:string;filename:string;status:string;page_count:number|null;page_map:{status:string;page_count:number}|null;model_estimates:Estimate[];file_model:{provider:string;model:string}|null};
type Model={provider:string;model:string;kind:string;inputPrice:number;outputPrice:number};

export default function TalkPage() {
  const {id}=useParams<{id:string}>();
  const router=useRouter();
  const {data:session,isPending}=auth.useSession();
  const [file,setFile]=useState<File|null>(null);
  const [models,setModels]=useState<Model[]>([]);
  const [availability,setAvailability]=useState<Record<string,boolean>>({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!session)return;
    let active=true;
    setLoading(true);setError("");
    Promise.all([fetch("/api/context",{cache:"no-store"}),fetch("/api/models",{cache:"no-store"})]).then(async([filesResponse,modelsResponse])=>{
      if(!filesResponse.ok||!modelsResponse.ok)throw Error("Could not load the file and models.");
      const [files,catalog]=await Promise.all([filesResponse.json(),modelsResponse.json()]);
      if(!active)return;
      const selected=files.files.find((item:File)=>item.id===id && item.status==="ready");
      if(!selected){setFile(null);setError("This file is unavailable or has been deleted.");return;}
      setFile(selected);setModels(catalog);setAvailability(files.availability);
    }).catch(()=>{if(active)setError("Could not load the file and models. Please try again.");}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[session,id]);
  const computing=!!file&&(file.page_map?.status==="computing"||file.model_estimates.some(item=>item.computing));
  useEffect(()=>{
    if(!session||!computing)return;
    let active=true;
    const timer=setInterval(()=>{fetch("/api/context",{cache:"no-store"}).then(response=>{if(!response.ok)throw Error();return response.json();}).then(data=>{if(!active)return;const current=data.files.find((item:File)=>item.id===id&&item.status==="ready");if(current)setFile(current);else {setFile(null);setError("This file is unavailable or has been deleted.");}setAvailability(data.availability);}).catch(()=>{});},3000);
    return()=>{active=false;clearInterval(timer);};
  },[session,computing,id]);
  return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10">
    <ConsoleHeader signedIn={!!session}/>
    {isPending?<p className="py-10">Loading…</p>:!session?<p className="py-10">Please <Link href="/">sign in</Link> to talk to this PDF.</p>:<div className="console-workspace mt-8">
      <label className="console-mobile-nav"><span>Console section</span><select className="select select-bordered w-full" value="context" onChange={event=>router.push(`/?tab=${event.target.value}`)}>{sections.map(section=><option key={section.id} value={section.id}>{section.label}</option>)}</select></label>
      <nav className="console-tabs" aria-label="Console sections">{sections.map(({id:section,label,Icon})=><Link key={section} href={`/?tab=${section}`} aria-current={section==="context"?"page":undefined}><Icon aria-hidden="true"/>{label}</Link>)}</nav>
      <div className="console-workspace-content">
        {loading?<p>Loading file…</p>:error?<div><p className="console-error" role="alert">{error}</p><Link className="activity-link" href="/?tab=context">Back to context files</Link></div>:file&&<ContextTalkPanel fileId={file.id} filename={file.filename} file={file} models={file.model_estimates} dropdownOptions={models.filter(model=>model.kind==="text"&&availability[model.provider]&&file.model_estimates.some(item=>item.provider===model.provider&&item.model===model.model))} mapReady={file.page_map?.status==="ready"} pageCount={file.page_count??file.page_map?.page_count??null} open onClose={()=>router.push("/?tab=context")}/>}
      </div>
    </div>}
  </main>;
}
