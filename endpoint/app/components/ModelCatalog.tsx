"use client";
import { useEffect, useState } from "react";
import ModelTestDialog from "./ModelTestDialog";
import { compareModelPrices } from "../../lib/model-pricing";
import PriceBadge from "./PriceBadge";
import { cacheWriteFields } from "../../lib/cache-pricing-fields";
import { RiAiGenerate } from "react-icons/ri";
import { FiCheckCircle, FiRefreshCw } from "react-icons/fi";
import ModelExtraPricing, { emptyExtra, extraPayload, type ExtraPricing } from "./ModelExtraPricing";
import LongContextPricing, { type LongContext } from "./LongContextPricing";
import CachePricing, { emptyCachePricing, cachePricingPayload, type CachePricingValues } from "./CachePricing";

export type CatalogModel = {
  provider: string;
  model: string;
  longContextPricing: LongContext;
  kind: "text" | "image";
  inputPrice: number;
  outputPrice: number;
  cacheReadPrice: number|null;
  cacheWrite5mPrice: number|null;
  cacheWrite1hPrice: number|null;
  cacheWrite30mPrice: number|null;
  cacheWrite12hPrice: number|null;
  reasoningSupported: boolean|null;
  reasoningPricing: 'output'|'separate'|null;
  reasoningPrice: number|null;
  webSearchSupported: boolean|null;
  webSearchPrice: number|null;
  webSearchUnit: 'calls'|'queries'|null;
};
type Provider = "openai" | "anthropic" | "gemini";
const names: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
};
function ModelPriceDetails({entry}:{entry:CatalogModel}) {
  const tokenRate=(price:number|null|undefined)=>price == null ? 'Unknown' : `$${price} / million tokens`;
  const rows:[string,string][]=[['Input',tokenRate(entry.inputPrice)],['Output',tokenRate(entry.outputPrice)],['Cached input',tokenRate(entry.cacheReadPrice)]];
  for(const field of cacheWriteFields(entry.provider))rows.push([field.label,tokenRate(entry[field.key])]);
  if(entry.longContextPricing?.mode==='tier') {
    rows.push(['Long-context threshold', `More than ${entry.longContextPricing.threshold?.toLocaleString()} input tokens`]);
    for(const [key,label] of [['inputPrice','Input'],['outputPrice','Output'],['cacheReadPrice','Cached input'],...cacheWriteFields(entry.provider).map(f=>[f.key,f.label]),['reasoningPrice','Separate reasoning']] as [keyof NonNullable<LongContext>,string][]) rows.push([`Long context · ${label}`,tokenRate(entry.longContextPricing[key] as number|null|undefined)]);
  } else rows.push(['Context pricing',entry.longContextPricing?.mode==='none'?'Same rates at all lengths':'Unknown']);
  if(entry.kind==='text') {
    const reasoning=entry.reasoningSupported == null ? 'Unknown' : !entry.reasoningSupported ? 'Not supported' : entry.reasoningPricing==='output' ? 'Included in output pricing' : entry.reasoningPricing==='separate' && entry.reasoningPrice != null ? tokenRate(entry.reasoningPrice) : 'Supported; price unknown';
    const search=entry.webSearchSupported == null ? 'Unknown' : !entry.webSearchSupported ? 'Not supported' : entry.webSearchPrice != null && entry.webSearchUnit ? `$${entry.webSearchPrice} / 1,000 ${entry.webSearchUnit}` : 'Supported; price unknown';
    rows.push(['Reasoning',reasoning],['Web search',search]);
  }
  return <details className="model-price-details"><summary>Input ${entry.inputPrice} · Output ${entry.outputPrice} per million tokens</summary>
    <table className="model-price-table"><caption className="sr-only">Pricing details for {entry.model}</caption><tbody>{rows.map(([label,value])=><tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
  </details>;
}
export default function ModelCatalog({
  models,
  availability,
  onChanged,
  initialProvider,
  initialTab = 'available',
}: {
  models: CatalogModel[];
  availability: Record<string, boolean>;
  onChanged: () => Promise<void>;
  initialProvider?: Provider;
  initialTab?: 'available'|'add';
}) {
  const [provider, setProvider] = useState<Provider>(
      initialProvider || "openai",
    ),
    [model, setModel] = useState(""),
    [tested, setTested] = useState(false),
    [input, setInput] = useState(""),
    [output, setOutput] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [pricing, setPricing] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [longContext, setLongContext] = useState<LongContext>(null);
  const [editLongContext, setEditLongContext] = useState<LongContext>(null);
  const [cache, setCache] = useState<CachePricingValues>(emptyCachePricing);
  const [editCache, setEditCache] = useState<CachePricingValues>(emptyCachePricing);
  const [extra, setExtra] = useState<ExtraPricing>(emptyExtra);
  const [editExtra, setEditExtra] = useState<ExtraPricing>(emptyExtra);
  const [testEntry, setTestEntry] = useState<CatalogModel | null>(null);
  const [tab,setTab]=useState<'available'|'add'>(initialTab);
  const [testImage, setTestImage] = useState<{
    image: string;
    mimeType: string;
  } | null>(null);
  const [kind, setKind] = useState<"text" | "image">("text");
  const [editing, setEditing] = useState(""),
    [editInput, setEditInput] = useState(""),
    [editOutput, setEditOutput] = useState("");
  useEffect(() => {
    if (!availability[provider]) {
      const first = (Object.keys(names) as Provider[]).find(
        (p) => availability[p],
      );
      if (first) {
        setProvider(first);
        setTested(false);
      }
    }
  }, [availability, provider]);
  async function requestTest(payload: Record<string, unknown>) {
    const response = await fetch("/api/test-model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok || !data.passed)
      throw Error(data.error || data.detail || "Test failed.");
    return data;
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setPricing("");
    setTested(false);
    setTestImage(null);
    try {
      const result = await requestTest({
        provider,
        model,
        structuredOutputs: false,
        webSearch: false,
        kind,
        prompt:
          kind === "image"
            ? "The milky way as seen from earth"
            : "Reply with the single word OK.",
      });
      if (kind === "image" && result.image && result.mimeType)
        setTestImage({ image: result.image, mimeType: result.mimeType });
      setTested(true);
      setMessage(
        kind === "image"
          ? "Image model test passed. Enter its token pricing below."
          : "Model test passed. Choose how to provide pricing.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Model test failed.");
    } finally {
      setBusy(false);
    }
  }
  async function lookup(entry?: CatalogModel) {
    setBusy(true); setRefreshing(true); setMessage(""); setPricing("");
    const targetProvider = (entry?.provider || provider) as Provider;
    const targetModel = entry?.model || model;
    const targetKind = entry?.kind || kind;
    const lookupModel = targetKind === "text" ? {provider:targetProvider,model:targetModel} : models.find(m=>m.kind==='text' && availability[m.provider]);
    try {
      if (!lookupModel) throw Error("Add a text model that supports web search to look up image pricing.");
      const result = await requestTest({
        provider:lookupModel.provider, model:lookupModel.model,
        structuredOutputs:true, webSearch:true, usagePurpose:'price_lookup',
        prompt:`Search the official provider documentation for the current standard API prices and capabilities of ${names[targetProvider]} model ${targetModel} (model type: ${targetKind}). Use only pricing effective today, not announced future rates. If the provider charges separately for cache writes, report the matching cache write rate even when the provider labels the cache read rate as cached input. Do not guess. In the answer field return a JSON-encoded object with input_price and output_price (USD per million tokens, or null if unknown), cache_read_price, cache_write_5m_price, cache_write_1h_price, cache_write_30m_price, cache_write_12h_price (USD per million tokens, or null if unknown or not applicable), reasoning_supported and web_search_supported (boolean or null if unknown), reasoning_pricing ("output" if reasoning tokens are billed as ordinary output, "separate" if separately priced, or null), reasoning_price (USD per million reasoning tokens only if separate, otherwise null), web_search_price (USD per 1000 calls or queries, or null), and web_search_unit ("calls", "queries", or null). Also include long_context_pricing as null if unknown, {"mode":"none"} only if the official documentation confirms no tier, or {"mode":"tier","threshold":number,"inputPrice":number|null,"outputPrice":number|null,"cacheReadPrice":number|null,"cacheWrite5mPrice":number|null,"cacheWrite1hPrice":number|null,"cacheWrite30mPrice":number|null,"cacheWrite12hPrice":number|null,"reasoningPrice":number|null} for prices applying to the whole request above the input token threshold. Use the standard short-context prices in the fields above. Do not infer missing long-context rates. Put an official source URL in source_url.`,
      });
      const json = JSON.parse(result.output), answer = typeof json.answer === "string" ? JSON.parse(json.answer) : json.answer;
      if (!answer || typeof answer!=='object') throw Error('Pricing could not be identified.');
      const validPrice=(v:unknown):v is number=>typeof v==='number' && Number.isFinite(v) && v>=0 && v<=1000000;
      if(!validPrice(answer.input_price) && !validPrice(answer.output_price) && !['cache_read_price','cache_write_5m_price','cache_write_1h_price','cache_write_30m_price','cache_write_12h_price'].some(key=>validPrice(answer[key])) && typeof answer.reasoning_supported!=='boolean' && typeof answer.web_search_supported!=='boolean')throw Error('No pricing or capability information was identified.');
      if(validPrice(answer.input_price)) (entry?setEditInput:setInput)(String(answer.input_price));
      if(validPrice(answer.output_price)) (entry?setEditOutput:setOutput)(String(answer.output_price));
      const cacheFields = [['cache_read_price','cacheReadPrice'],['cache_write_5m_price','cacheWrite5mPrice'],['cache_write_1h_price','cacheWrite1hPrice'],['cache_write_30m_price','cacheWrite30mPrice'],['cache_write_12h_price','cacheWrite12hPrice']] as const;
      (entry?setEditCache:setCache)(prev=>{const next={...prev};for(const [source,key] of cacheFields)if(validPrice(answer[source]))next[key]=String(answer[source]);return next;});
      const long=answer.long_context_pricing;
      if(long?.mode==='none') (entry?setEditLongContext:setLongContext)({mode:'none'});
      else if(long?.mode==='tier' && Number.isSafeInteger(long.threshold) && long.threshold>0) {
        const next:Record<string,unknown>={mode:'tier',threshold:long.threshold};
        for(const key of ['inputPrice','outputPrice','cacheReadPrice','cacheWrite5mPrice','cacheWrite1hPrice','cacheWrite30mPrice','cacheWrite12hPrice','reasoningPrice']) next[key]=validPrice(long[key])?long[key]:null;
        (entry?setEditLongContext:setLongContext)(next as LongContext);
      }
      if(targetKind==='text') {
        const setValue=entry?setEditExtra:setExtra;
        setValue(prev=>{
          const next={...prev};
          if(typeof answer.reasoning_supported==='boolean') {next.reasoningSupported=answer.reasoning_supported?'yes':'no';if(!answer.reasoning_supported){next.reasoningPricing='unknown';next.reasoningPrice='';}}
          if(answer.reasoning_supported===true && ['output','separate'].includes(answer.reasoning_pricing)) {next.reasoningPricing=answer.reasoning_pricing;if(answer.reasoning_pricing==='output')next.reasoningPrice='';else if(validPrice(answer.reasoning_price))next.reasoningPrice=String(answer.reasoning_price);}
          if(typeof answer.web_search_supported==='boolean') {next.webSearchSupported=answer.web_search_supported?'yes':'no';if(!answer.web_search_supported)next.webSearchPrice='';}
          if(answer.web_search_supported===true && validPrice(answer.web_search_price) && ['calls','queries'].includes(answer.web_search_unit)){next.webSearchPrice=String(answer.web_search_price);next.webSearchUnit=answer.web_search_unit;}
          return next;
        });
      }
      setPricing(`Suggested by ${lookupModel.provider} · ${lookupModel.model}; verify capabilities, prices and units with the provider before saving. Source: ${json.source_url || result.links?.[0] || "not provided"}. Unknown values were left unchanged.`);
    } catch(error) {setMessage((error instanceof Error ? error.message : "Pricing lookup failed.")+" You can enter pricing manually.");}
    finally {setRefreshing(false);setBusy(false);}
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model,
          kind,
          inputPrice: Number(input),
          outputPrice: Number(output),
          ...extraPayload(kind === "text" ? extra : emptyExtra()),
          ...cachePricingPayload(cache),
          longContextPricing: longContext,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not add model.");
      setModel("");
      setInput("");
      setOutput("");
      setExtra(emptyExtra());
      setCache(emptyCachePricing());
      setLongContext(null);
      setTested(false);
      setTestImage(null);
      setPricing("");
      setMessage("Model added.");
      await onChanged();
      setTab('available');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not add model.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function saveEdit(e: React.FormEvent, entry: CatalogModel) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: entry.provider,
          model: entry.model,
          inputPrice: Number(editInput),
          outputPrice: Number(editOutput),
          ...extraPayload(entry.kind === "text" ? editExtra : emptyExtra()),
          ...cachePricingPayload(editCache),
          longContextPricing: editLongContext,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not save pricing.");
      setEditing("");
      setMessage("Pricing saved.");
      await onChanged();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save pricing.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(entry: CatalogModel) {
    if (!window.confirm(`Delete ${entry.model} from your model catalog?`))
      return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/models", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: entry.provider, model: entry.model }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not delete model.");
      setMessage("Model deleted.");
      await onChanged();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not delete model.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="card console-card border mb-6"
      aria-labelledby="models-title"
    >
      <div className="card-body">
        <h2 id="models-title" className="card-title">
          Models and pricing
        </h2>
        <p className="console-muted">
          Add and test a model before selecting it for the guard or an endpoint.
          Token prices are in USD per million tokens; web search prices are per
          1,000 calls or queries. Prices are informational and do not set provider charges.
        </p>
        <p className="console-muted text-sm">
          Price indicators and sorting use the combined cost of one million
          input and one million output tokens. The color moves from green at $0
          to red at $100 or more on a logarithmic scale. Actual costs depend on
          usage.
        </p>
        {tab==='available'&&!editing&&<div className="mt-2"><button type="button" className="btn btn-lg console-primary" onClick={()=>{setMessage('');setTab('add')}}><RiAiGenerate aria-hidden="true"/> Add model</button></div>}
        <section
          className="model-catalog-form"
          aria-labelledby="add-model-title" hidden={tab!=='add'}
        >
          <h3 id="add-model-title" className="model-section-heading">
            Add a Model
          </h3>
          <div className="model-catalog-entry">
            <div>
              <form className="grid gap-3" onSubmit={verify}>
                <label>
                  Model type
                  <select
                    className="select select-bordered w-full mt-1"
                    disabled={refreshing}
                    value={kind}
                    onChange={(e) => {
                      const next = e.target.value as "text" | "image";
                      setKind(next);
                      setExtra(emptyExtra());
                      setCache(emptyCachePricing());
                      setTested(false);
                      setPricing("");
                      if (next === "image" && provider === "anthropic")
                        setProvider("openai");
                    }}
                  >
                    <option value="text">Text</option>
                    <option value="image">Image generation</option>
                  </select>
                </label>
                <label>
                  Provider
                  <select
                    className="select select-bordered w-full mt-1"
                    disabled={refreshing}
                    value={provider}
                    onChange={(e) => {
                      setProvider(e.target.value as Provider);
                      setExtra(emptyExtra());
                      setCache(emptyCachePricing());
                      setTested(false);
                      setPricing("");
                      setInput("");
                      setOutput("");
                    }}
                  >
                    {(Object.keys(names) as Provider[]).map((p) => (
                      <option
                        key={p}
                        value={p}
                        disabled={
                          !availability[p] ||
                          (kind === "image" && p === "anthropic")
                        }
                      >
                        {names[p]}
                        {!availability[p] ? " (not configured)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Model identifier
                  <input
                    className="input input-bordered w-full mt-1"
                    disabled={refreshing}
                    value={model}
                    maxLength={200}
                    required
                    onChange={(e) => {
                      setModel(e.target.value);
                      setExtra(emptyExtra());
                      setCache(emptyCachePricing());
                      setTested(false);
                      setPricing("");
                      setInput("");
                      setOutput("");
                    }}
                    placeholder="Enter a model identifier"
                  />
                </label>
                <p className="console-muted text-sm">
                  Testing sends a request to the provider and may incur charges.
                  The model is checked again when added.
                </p>
                <div className="flex flex-wrap gap-3">
                <button
                  className="btn console-primary model-test-submit"
                  disabled={busy || !availability[provider]}
                >
                  <span aria-hidden={busy} className={busy ? "model-test-submit-placeholder" : undefined}>Start test to add</span>
                  {busy && <span className="model-test-submit-loading">Please wait…</span>}
                </button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={()=>{setMessage('');setTab('available')}}>Cancel</button>
                </div>
              </form>
              {message && (
                <p role="status" className={message.startsWith('Model test passed.')||message.startsWith('Image model test passed.')?'model-test-passed mt-2':'mt-2 console-error'}>
                  {(message.startsWith('Model test passed.')||message.startsWith('Image model test passed.'))&&<FiCheckCircle aria-hidden="true"/>}
                  {message}
                </p>
              )}
            </div>
            <div>
              {tested && (
                <form className="grid gap-3 mt-2" onSubmit={save}>
                  {testImage && (
                    <img
                      className="model-test-image"
                      src={`data:${testImage.mimeType};base64,${testImage.image}`}
                      alt="Image generated by the model test"
                    />
                  )}
                  {kind === "text" && (
                    <>
                      <p>
                        Would you like this model to look up pricing and capabilities, or
                        enter them manually?
                      </p>
                      <div>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busy}
                          onClick={() => void lookup()}
                        >
                          <FiRefreshCw aria-hidden="true" className={refreshing ? "motion-safe:animate-spin" : undefined}/> {refreshing ? "Looking up pricing…" : "Look up pricing and capabilities"}
                        </button>
                      </div>
                      <p className="console-muted text-sm">
                        Lookup uses web search and may incur charges. Results
                        can be inaccurate; verify them with the provider.
                      </p>
                      {pricing && (
                        <p className="console-muted text-sm">{pricing}</p>
                      )}
                    </>
                  )}
                  {kind === "image" && (
                    <p className="console-muted text-sm">
                      Enter the provider’s image input and output token rates.
                      Actual charges may also depend on resolution and other
                      pricing rules.
                    </p>
                  )}
                  <fieldset disabled={refreshing} aria-busy={refreshing} className="grid gap-3">
                  <label>
                    Input price (USD / million tokens)
                    <input
                      className="input input-bordered w-full mt-1"
                      type="number"
                      min="0"
                      max="1000000"
                      step="any"
                      required
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                    />
                  </label>
                  <label>
                    Output price (USD / million tokens)
                    <input
                      className="input input-bordered w-full mt-1"
                      type="number"
                      min="0"
                      max="1000000"
                      step="any"
                      required
                      value={output}
                      onChange={(e) => setOutput(e.target.value)}
                    />
                  </label>
                  <LongContextPricing provider={provider} value={longContext} onChange={setLongContext}/>
                  <CachePricing provider={provider} value={cache} onChange={setCache}/>
                  {kind === "text" && <ModelExtraPricing value={extra} onChange={setExtra}/>}
                  </fieldset>
                  <button className="btn console-primary" disabled={busy}>
                    {busy ? "Saving…" : "Add model"}
                  </button>
                </form>
              )}
              {!tested && (
                <p className="console-muted text-sm">
                  {kind === "image"
                    ? "Test the model to see its generated image and enter pricing."
                    : "Test the model to enter pricing."}
                </p>
              )}
            </div>
          </div>
        </section>
        <section aria-labelledby="available-models-title" hidden={tab!=='available'}>
        {message && tab==='available' && <p role="status">{message}</p>}
        <h3 id="available-models-title" className="model-section-heading mt-6">{editing ? "Edit pricing" : "Available Models"}</h3>
        <div className={`model-catalog-layout${editing ? " model-catalog-layout-editing" : ""}`}>
          {(["text", "image"] as const).filter(modelKind => !editing || models.some(entry => entry.kind === modelKind && entry.provider + "\0" + entry.model === editing)).map((modelKind) => (
            <section
              key={modelKind}
              className="model-catalog-list"
              aria-labelledby={`${modelKind}-models-title`}
            >
              <h3 id={`${modelKind}-models-title`} className="font-semibold">
                {modelKind === "text" ? "Text models" : "Image models"}
              </h3>
              {!models.some((entry) => entry.kind === modelKind) && (
                <p className="console-muted mt-2">
                  No {modelKind} models added yet.
                </p>
              )}
              <div className="grid gap-3 mt-4">
                {models
                  .filter((entry) => entry.kind === modelKind && (!editing || entry.provider + "\0" + entry.model === editing))
                  .sort(compareModelPrices)
                  .map((entry) => {
                    const id = entry.provider + "\0" + entry.model;
                    return (
                      <div key={id} className="console-surface rounded-xl p-4">
                        <div className="flex items-center gap-2">
                          <strong>
                            {names[entry.provider as Provider] ||
                              entry.provider}{" "}
                            · {entry.model}
                          </strong>
                          {entry.kind === "image" && (
                            <span className="console-muted text-sm">Image</span>
                          )}
                          <PriceBadge model={entry} />
                        </div>
                        {editing === id ? (
                          <form
                            className="grid gap-2 mt-2"
                            onSubmit={(e) => void saveEdit(e, entry)}
                          >
                            <fieldset disabled={refreshing} aria-busy={refreshing} className={`grid gap-4 items-start${entry.kind === "text" ? " md:grid-cols-2" : ""}`}>
                            <div className="grid gap-2">
                            <label>
                              Input price (USD / million tokens)
                              <input
                                className="input input-bordered w-full mt-1"
                                type="number"
                                min="0"
                                max="1000000"
                                step="any"
                                required
                                value={editInput}
                                onChange={(e) => setEditInput(e.target.value)}
                              />
                            </label>
                            <label>
                              Output price (USD / million tokens)
                              <input
                                className="input input-bordered w-full mt-1"
                                type="number"
                                min="0"
                                max="1000000"
                                step="any"
                                required
                                value={editOutput}
                                onChange={(e) => setEditOutput(e.target.value)}
                              />
                            </label>
                            <LongContextPricing provider={entry.provider} value={editLongContext} onChange={setEditLongContext}/>
                            <CachePricing provider={entry.provider} value={editCache} onChange={setEditCache}/>
                            </div>
                            {entry.kind === "text" && <ModelExtraPricing value={editExtra} onChange={setEditExtra}/>}
                            </fieldset>
                            <p className="console-muted text-sm">Refreshing uses a model and web search, may incur charges, and can be inaccurate. Review the suggested values before saving.</p>
                            {pricing && <p className="console-muted text-sm" role="status">{pricing}</p>}
                            {message && <p className="console-error text-sm" role="status">{message}</p>}
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className="btn console-primary btn-sm" disabled={busy} onClick={()=>void lookup(entry)}><FiRefreshCw aria-hidden="true" className={refreshing ? "motion-safe:animate-spin" : undefined}/> {refreshing ? "Refreshing…" : "Refresh pricing"}</button>
                              <button
                                className="btn console-secondary btn-sm"
                                disabled={busy}
                              >
                                Save pricing
                              </button>{" "}
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busy}
                                onClick={() => setEditing("")}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <ModelPriceDetails entry={entry}/>
                            <div className="flex flex-wrap gap-2 mt-2">
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={busy}
                                onClick={() => {
                                  setEditing(id); setPricing(""); setMessage("");
                                  setEditLongContext(entry.longContextPricing ?? null);
                                  setEditInput(String(entry.inputPrice));
                                  setEditOutput(String(entry.outputPrice));
                                  setEditCache({cacheReadPrice:entry.cacheReadPrice == null ? '' : String(entry.cacheReadPrice),cacheWrite5mPrice:entry.cacheWrite5mPrice == null ? '' : String(entry.cacheWrite5mPrice),cacheWrite1hPrice:entry.cacheWrite1hPrice == null ? '' : String(entry.cacheWrite1hPrice),cacheWrite30mPrice:entry.cacheWrite30mPrice == null ? '' : String(entry.cacheWrite30mPrice),cacheWrite12hPrice:entry.cacheWrite12hPrice == null ? '' : String(entry.cacheWrite12hPrice)});
                                  setEditExtra({reasoningSupported:entry.reasoningSupported == null ? 'unknown' : entry.reasoningSupported ? 'yes' : 'no',reasoningPricing:entry.reasoningPricing ?? 'unknown',reasoningPrice:entry.reasoningPrice == null ? '' : String(entry.reasoningPrice),webSearchSupported:entry.webSearchSupported == null ? 'unknown' : entry.webSearchSupported ? 'yes' : 'no',webSearchPrice:entry.webSearchPrice == null ? '' : String(entry.webSearchPrice),webSearchUnit:entry.webSearchUnit ?? 'calls'});
                                }}
                              >
                                Edit pricing
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={!availability[entry.provider]}
                                onClick={() => setTestEntry(entry)}
                              >
                                Test
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={busy}
                                onClick={() => void remove(entry)}
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>
            </section>
          ))}
        </div>
        </section>
        {testEntry && <ModelTestDialog provider={testEntry.provider as Provider} models={[testEntry.model]} kind={testEntry.kind} onClose={() => setTestEntry(null)}/>}
      </div>
    </section>
  );
}
