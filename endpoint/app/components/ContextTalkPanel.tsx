'use client';
import {useState} from 'react';
type Model={provider:string;model:string};
type SelectedTopic={domain:string|null;name:string;start_page:number;end_page:number;rangeSource:'topic'|'domain'|'page'};
type Reply={selectedTopics:SelectedTopic[]|null;question:string;answer:string;provider:string;model:string;mode:'whole'|'map';pageCount:number|null;pages:number[]|null;usedWhole:boolean;cost:{amount:number|null;complete:boolean;notes:string[]}};
const labels:Record<string,string>={openai:'OpenAI',anthropic:'Anthropic',gemini:'Gemini'};
function money(value:number) {return value>0&&value<0.00000001?'<$0.00000001':'$'+value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:8});}
export default function ContextTalkPanel({fileId,models,mapReady,pageCount,open,onClose}:{fileId:string;models:Model[];mapReady:boolean;pageCount:number|null;open:boolean;onClose:()=>void}) {
 const [selected,setSelected]=useState(''),[mode,setMode]=useState<'whole'|'map'>('whole'),[question,setQuestion]=useState(''),[includeHistory,setIncludeHistory]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[replies,setReplies]=useState<Reply[]>([]);
 const chosen=models.find(m=>JSON.stringify([m.provider,m.model])===selected);
 async function submit(event:React.FormEvent) {
  event.preventDefault();if(!chosen||!question.trim())return;
  setBusy(true);setError('');
  try {
   const history=includeHistory?replies.flatMap(r=>[{role:'user',text:r.question},{role:'assistant',text:r.answer}]).slice(-20):[];
   const response=await fetch(`/api/context/${fileId}/talk`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...chosen,mode,question,history})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'Could not answer the question.');
   setReplies(prev=>[...prev,{question,provider:chosen.provider,model:chosen.model,mode,pageCount,...result}]);setQuestion('');
  } catch(cause){setError(cause instanceof Error?cause.message:'Could not answer the question.');}finally{setBusy(false);}
 }
 return <section id={`context-talk-panel-${fileId}`} hidden={!open} className="context-file-panel mt-4" aria-labelledby={`context-talk-panel-title-${fileId}`}><div className="flex items-center justify-between gap-3"><h5 id={`context-talk-panel-title-${fileId}`} className="font-bold">Talk to PDF</h5><button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close Talk to PDF">Close</button></div>
  <p className="console-muted text-sm mt-2">Ask as an administrator using a configured model. This test calls providers directly and does not apply an endpoint’s guard or usage terms. Mapped questions also send the question and page map to the selected model. Provider charges apply.</p>
  <form className="grid gap-3 mt-3" onSubmit={submit}>
   <fieldset disabled={busy} className="grid gap-3"><label>Model<select className="select select-bordered w-full mt-1" value={selected} required onChange={e=>setSelected(e.target.value)}><option value="">Choose a model</option>{models.map(m=><option key={JSON.stringify([m.provider,m.model])} value={JSON.stringify([m.provider,m.model])}>{labels[m.provider]??m.provider} · {m.model}</option>)}</select></label>
    <label>PDF method<select className="select select-bordered w-full mt-1" value={mode} onChange={e=>setMode(e.target.value as 'whole'|'map')}><option value="whole">Whole file</option><option value="map" disabled={!mapReady}>Select pages using map{!mapReady?' (create a map first)':''}</option></select></label>
    {mode==='map'&&!mapReady&&<p className="console-error text-sm">The map is no longer ready. Choose the whole file or create a map.</p>}
    <label>Question<textarea className="textarea textarea-bordered w-full mt-1" rows={3} maxLength={10000} required value={question} onChange={e=>setQuestion(e.target.value)} placeholder="What would you like to know about this PDF?"/></label>
    <label className="flex items-center gap-2"><input type="checkbox" className="console-checkbox" checked={includeHistory} onChange={e=>setIncludeHistory(e.target.checked)}/> Include previous questions and answers</label>
    <p className="console-muted text-sm">For a fair cost comparison, ask the same question with each method and leave conversation history off. Map selection may omit relevant pages.</p>
   </fieldset>
   <div className="flex flex-wrap gap-2"><button className="btn console-primary" disabled={busy||!chosen||!question.trim()||(mode==='map'&&!mapReady)}>{busy?'Thinking…':'Ask question'}</button><button type="button" className="btn console-secondary" disabled={busy||!replies.length} onClick={()=>setReplies([])}>Clear conversation</button></div>
  </form>
  {error&&<p className="console-error mt-3" role="alert">{error}</p>}
  <div className="grid gap-3 mt-4" aria-live="polite">{replies.slice().reverse().map((reply,index)=><article key={replies.length-1-index} className="border console-border rounded-xl p-4"><p className="font-semibold whitespace-pre-wrap">{reply.question}</p><div className="console-muted text-sm mt-1"><span>{labels[reply.provider]??reply.provider} · {reply.model} · </span>{reply.mode==='whole'?<span>Whole file</span>:<details className="inline-block align-top"><summary className="cursor-pointer underline underline-offset-2">{reply.usedWhole?'100% of pages used (full PDF)':reply.pageCount && reply.pages ? `${(reply.pages.length / reply.pageCount * 100).toLocaleString('en-US',{maximumFractionDigits:1})}% of pages used` : 'Page percentage unavailable'}</summary><div className="mt-2"><p className="font-semibold">Selected topics</p>{reply.selectedTopics?.length?<ul className="list-disc pl-5 mt-1">{reply.selectedTopics.map((topic,i)=><li key={i}>{topic.domain?`${topic.domain} · `:''}{topic.name} — {topic.start_page===topic.end_page?`page ${topic.start_page}`:`pages ${topic.start_page}–${topic.end_page}`}{topic.rangeSource==='domain'?' (whole domain; legacy map)':''}</li>)}</ul>:<p>{reply.usedWhole && !reply.pages?.length?'No topics were selected, so the full PDF was used.':'No topic details are available for this map.'}</p>}</div></details>}</div><p className="whitespace-pre-wrap mt-3">{reply.answer}</p><p className="font-bold mt-3">{reply.cost.amount==null?'Cost unavailable':`${reply.cost.complete?'Estimated total':'Partial estimate'}: ${money(reply.cost.amount)}`}</p>{!reply.cost.complete&&<p className="console-muted text-sm">Some pricing or provider usage was unavailable. Actual charges may be higher.</p>}{reply.cost.notes.length>0&&<ul className="console-muted text-sm mt-1">{reply.cost.notes.map((note,i)=><li key={i}>{note}</li>)}</ul>}</article>)}</div>
 </section>;
}
