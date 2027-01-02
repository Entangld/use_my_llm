"use client";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {readEventStream} from "../../lib/stream-protocol";
import {protectCurrencyMath} from "../../lib/markdown-math";
import FileModelDropdown from "./FileModelDropdown";
type Model = { provider: string; model: string };
type SelectedTopic = {
  domain: string | null;
  name: string;
  start_page: number;
  end_page: number;
  rangeSource: "topic" | "domain" | "page";
  additionalPages?: number[];
};
type Reply = {
  id:string;
  createdAt:string;
  includeHistory:boolean;
  selectedTopics: SelectedTopic[] | null;
  question: string;
  answer: string;
  provider: string;
  model: string;
  mode: "whole" | "map";
  pageCount: number | null;
  pages: number[] | null;
  usedWhole: boolean;
  cost: { amount: number | null; complete: boolean; notes: string[] };
};
const labels: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
};
function money(value: number) {
  return value > 0 && value < 0.00000001
    ? "<$0.00000001"
    : "$" +
        value.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 8,
        });
}
function messageTime(value: string, previous?: string) {
  const date = new Date(value);
  const previousDate = previous ? new Date(previous) : null;
  const time = date.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", hour12: true});
  if (previousDate && date.toDateString() === previousDate.toDateString()) return time;
  const day = date.getDate();
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({1: "st", 2: "nd", 3: "rd"} as Record<number, string>)[day % 10] ?? "th";
  const month = date.toLocaleDateString("en-GB", {month: "short"});
  return `${day}${suffix} ${month} ${date.getFullYear()}, ${time}`;
}
function AnswerMarkdown({text}:{text:string}) {
 return <div className="context-talk-markdown mt-3"><ReactMarkdown remarkPlugins={[remarkGfm,remarkMath,protectCurrencyMath]} rehypePlugins={[rehypeKatex]} skipHtml components={{
  a:({href,children})=><a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
  img:({alt})=><span>{alt||"Image"}</span>,
  table:({children})=><div className="context-talk-table"><table>{children}</table></div>,
 }}>{text}</ReactMarkdown></div>;
}
export default function ContextTalkPanel({
  fileId,
  filename,
  file,
  models,
  dropdownOptions,
  mapReady,
  pageCount,
  open,
  onClose,
}: {
  fileId: string;
  filename: string;
  file: {filename:string;model_estimates:{provider:string;model:string;estimatedCost:number|null}[];file_model:{provider:string;model:string}|null};
  models: Model[];
  dropdownOptions: {provider:string;model:string;inputPrice:number;outputPrice:number}[];
  mapReady: boolean;
  pageCount: number | null;
  open: boolean;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(""),
    [mode, setMode] = useState<"whole" | "map">(mapReady ? "map" : "whole"),
    [question, setQuestion] = useState(""),
    [includeHistory, setIncludeHistory] = useState(false),
    [configOpen, setConfigOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [partial, setPartial] = useState<{question:string;answer:string}|null>(null),
    [replies, setReplies] = useState<Reply[]>([]),
    [historyLoading, setHistoryLoading] = useState(true),
    [historyError, setHistoryError] = useState(""),
    [historyRetry, setHistoryRetry] = useState(0),
    [clearing, setClearing] = useState(false);
  useEffect(() => {
    const controller=new AbortController();
    setHistoryLoading(true);setHistoryError("");
    fetch(`/api/context/${fileId}/talk`,{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error('Could not load the saved conversation.');
      const data=await response.json();if(!Array.isArray(data.messages))throw Error('Could not load the saved conversation.');
      if(controller.signal.aborted)return;
      setReplies(data.messages);
      const last=data.messages.at(-1) as Reply|undefined;
      if(last){setSelected(JSON.stringify([last.provider,last.model]));setMode(last.mode==='map'&&mapReady?'map':'whole');setIncludeHistory(last.includeHistory===true);}
    }).catch(error=>{if(!controller.signal.aborted)setHistoryError(error instanceof Error?error.message:'Could not load the saved conversation.');}).finally(()=>{if(!controller.signal.aborted)setHistoryLoading(false);});
    return()=>controller.abort();
  },[fileId,historyRetry]);
  useEffect(() => {
    if (open && !replies.length) setMode(mapReady ? "map" : "whole");
  }, [open, mapReady, replies.length]);
  const chosen = models.find(
    (m) => JSON.stringify([m.provider, m.model]) === selected,
  );
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen || !question.trim() || historyLoading || !!historyError || clearing) return;
    setBusy(true);
    setError("");
    setStatus("Connecting…");
    setPartial({question,answer:""});
    try {
      const history = includeHistory
        ? replies
            .flatMap((r) => [
              { role: "user", text: r.question },
              { role: "assistant", text: r.answer },
            ])
            .slice(-20)
        : [];
      const response = await fetch(`/api/context/${fileId}/talk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...chosen, mode, question, history, includeHistory, stream:true }),
      });
      if (!response.ok) {const result=await response.json();throw Error(result.error || "Could not answer the question.");}
      let result:any;
      await readEventStream(response,'sse',(data:any,event)=>{
        if(event==='status'&&typeof data.message==='string')setStatus(data.message);
        if(event==='delta'&&typeof data.text==='string'){setStatus('Receiving the answer…');setPartial(current=>current?{...current,answer:current.answer+data.text}:current);}
        if(event==='completed')result=data;
        if(event==='error')throw Error(typeof data.error==='string'?data.error:'Could not answer the question.');
      });
      if(!result)throw Error('The response stream ended before completion.');
      setReplies((prev) => [
        ...prev,
        {
          question,
          provider: chosen.provider,
          model: chosen.model,
          mode,
          pageCount,
          ...result,
        },
      ]);
      setQuestion("");
      setConfigOpen(false);
      setPartial(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not answer the question.",
      );
    } finally {
      setBusy(false);
      setStatus("");
    }
  }
  async function clearConversation() {
    if(!window.confirm('Delete the saved conversation for this PDF? This cannot be undone.'))return;
    setClearing(true);setError("");
    try {
      const response=await fetch(`/api/context/${fileId}/talk`,{method:'DELETE'});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'Could not clear the saved conversation.');}
      setReplies([]);setPartial(null);setQuestion("");setConfigOpen(false);
    } catch(cause){setError(cause instanceof Error?cause.message:'Could not clear the saved conversation.');}
    finally {setClearing(false);}
  }
  return (
    <section
      id={`context-talk-panel-${fileId}`}
      hidden={!open}
      className="context-talk-panel"
      aria-labelledby={`context-talk-panel-title-${fileId}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div><h2 id={`context-talk-panel-title-${fileId}`} className="text-3xl font-bold">Talk to PDF</h2><p className="context-talk-filename mt-2">{filename}</p></div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close Talk to PDF"
        >
          Close
        </button>
      </div>
      <p className="console-muted text-sm mt-2">
        Ask as an administrator using a configured model. This test calls
        providers directly and does not apply an endpoint’s guard or usage
        terms. Mapped questions also send the question and page map to the
        selected model. Provider charges apply.
      </p>
      {historyLoading&&<p role="status" className="console-muted text-sm mt-3">Loading saved conversation…</p>}
      {historyError&&<div className="mt-3"><p role="alert" className="console-error">{historyError}</p><button type="button" className="btn btn-sm console-secondary mt-2" onClick={()=>setHistoryRetry(n=>n+1)}>Retry</button></div>}
      {replies.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className="btn btn-sm console-secondary" disabled={busy||clearing||historyLoading} aria-expanded={configOpen} aria-controls={`context-talk-config-${fileId}`} onClick={() => setConfigOpen(!configOpen)}>
            {configOpen ? "Close configuration" : "Configure"}
          </button>
          <button type="button" className="btn btn-sm console-secondary" disabled={busy||clearing||historyLoading} onClick={() => void clearConversation()}>{clearing?'Clearing…':'Clear conversation'}</button>
        </div>
      )}
      {replies.length > 0 && !configOpen && <p className="console-muted text-sm mt-2">{chosen ? `${labels[chosen.provider] ?? chosen.provider} · ${chosen.model}` : "Choose a model"} · {mode === "map" ? "File map" : "Whole file"} · History {includeHistory ? "on" : "off"}</p>}
      {(!replies.length || configOpen) && (
        <fieldset id={`context-talk-config-${fileId}`} disabled={busy||clearing||historyLoading||!!historyError} className="grid gap-3 mt-4">
          <div>
            <span>Model</span>
            <FileModelDropdown file={file} options={dropdownOptions} value={selected} disabled={busy||clearing||historyLoading||!!historyError} onChange={setSelected} emptyLabel="Choose a model" />
            <p className="console-muted text-sm mt-1">Prices estimate the input cost of using the whole file once. Actual request costs may differ.</p>
          </div>
          <label>
            PDF method
            <select className="select select-bordered w-full mt-1" value={mode} onChange={(e) => setMode(e.target.value as "whole" | "map")}>
              <option value="whole">Whole file</option>
              <option value="map" disabled={!mapReady}>Use file map{!mapReady ? " (create a map first)" : ""}</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="console-checkbox" checked={includeHistory} onChange={(e) => setIncludeHistory(e.target.checked)} />
            Include previous questions and answers
          </label>
          <p className="console-muted text-sm">For a fair cost comparison, ask the same question with each method and leave conversation history off. Map selection may omit relevant pages.</p>
        </fieldset>
      )}
      {mode === "map" && !mapReady && <p className="console-error text-sm mt-2">The map is no longer ready. Open configuration and choose the whole file or create a map.</p>}
      <div className={`grid gap-3${replies.length ? " mt-4" : ""}`} aria-live="polite">
        {replies.map((reply, index) => (
            <article key={reply.id || index}>
              <div className="context-talk-box p-4">
              <p className="font-semibold whitespace-pre-wrap">
                {reply.question}
              </p>
              <div className="console-muted text-sm mt-1">
                <span>
                  {labels[reply.provider] ?? reply.provider} · {reply.model}{" "}
                  ·{" "}
                </span>
                {reply.mode === "whole" ? (
                  <span>Whole file</span>
                ) : (
                  <details className="inline-block align-top">
                    <summary className="cursor-pointer underline underline-offset-2">
                      {reply.usedWhole
                        ? "100% of pages used (full PDF)"
                        : reply.pageCount && reply.pages
                          ? `${((reply.pages.length / reply.pageCount) * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}% of pages used`
                          : "Page percentage unavailable"}
                    </summary>
                    <div className="mt-2">
                      <p className="font-semibold">Selected topics</p>
                      {reply.selectedTopics?.length ? (
                        <ul className="list-disc pl-5 mt-1">
                          {reply.selectedTopics.map((topic, i) => (
                            <li key={i}>
                              {topic.domain ? `${topic.domain} · ` : ""}
                              {topic.name} —{" "}
                              {topic.start_page === topic.end_page
                                ? `page ${topic.start_page}`
                                : `pages ${topic.start_page}–${topic.end_page}`}
                              {!!topic.additionalPages?.length && ` · referenced pages ${topic.additionalPages.join(", ")}`}
                              {topic.rangeSource === "domain"
                                ? " (whole domain; legacy map)"
                                : ""}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>
                          {reply.usedWhole && !reply.pages?.length
                            ? "No topics were selected, so the full PDF was used."
                            : "No topic details are available for this map."}
                        </p>
                      )}
                    </div>
                  </details>
                )}
              </div>
              <AnswerMarkdown text={reply.answer}/>
              </div>
              <div className="console-muted text-sm mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p>
                {reply.cost.amount == null
                  ? "Cost unavailable"
                  : `${reply.cost.complete ? "Estimated total" : "Partial estimate"}: ${money(reply.cost.amount)}`}
              </p>
              {reply.createdAt && <time dateTime={reply.createdAt}>{messageTime(reply.createdAt, replies[index - 1]?.createdAt)}</time>}
              </div>
              {!reply.cost.complete && (
                <p className="console-muted text-sm">
                  Some pricing or provider usage was unavailable. Actual charges
                  may be higher.
                </p>
              )}
              {reply.cost.notes.length > 0 && (
                <ul className="console-muted text-sm mt-1">
                  {reply.cost.notes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        {partial && <article className="context-talk-box p-4"><p className="font-semibold whitespace-pre-wrap">{partial.question}</p>{partial.answer&&<AnswerMarkdown text={partial.answer} />}{busy&&<div className="context-talk-status console-muted text-sm mt-3" role="status"><img className="context-talk-status-robot" src="/icon.png" alt="" width={28} height={28}/><span>{status || 'Preparing an answer…'}</span></div>}{!busy&&error&&<p className="console-error text-sm mt-2">Response interrupted; cost may be incomplete.</p>}</article>}
      </div>
      {!busy && <form className={`grid gap-3 ${replies.length ? "mt-4" : "mt-2"}`} onSubmit={submit}>
        <label>
          {replies.length ? "Ask another question" : "Question"}
          <textarea className="textarea textarea-bordered context-talk-box w-full mt-1" rows={3} maxLength={10000} required disabled={busy||clearing||historyLoading||!!historyError} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What would you like to know about this PDF?" />
        </label>
        <div><button className="btn console-primary" disabled={busy || clearing || historyLoading || !!historyError || !chosen || !question.trim() || (mode === "map" && !mapReady)}>{busy ? "Thinking…" : "Ask question"}</button></div>
        {error && <p className="console-error" role="alert">{error}</p>}
      </form>}
    </section>
  );
}
