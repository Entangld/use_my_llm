"use client";
import { useEffect, useState } from "react";
import { createAuthClient } from "better-auth/react";
import { FiShield, FiKey, FiFileText, FiCpu, FiActivity, FiCheck, FiX } from "react-icons/fi";
import { RiAiGenerateText } from "react-icons/ri";
import { LuImage } from "react-icons/lu";
import ContextManager from "./components/ContextManager";
import { IoMdClose } from "react-icons/io";
import ConsoleHeader from "./components/ConsoleHeader";
import ModelCatalog, { type CatalogModel } from "./components/ModelCatalog";
import ActivityList from "./components/ActivityList";
import ModelSelect from "./components/ModelSelect";
import EndpointCreatedDialog from "./components/EndpointCreatedDialog";
import EndpointFavicon from "./components/EndpointFavicon";
import { useTermsReviewDialog } from "./components/TermsReviewDialog";
const client = createAuthClient();
const consoleTabs = ["endpoints", "guard", "context", "models", "activity"] as const;
type ConsoleTab = typeof consoleTabs[number];
type Endpoint = {
  id: string;
  domain: string;
  revoked: boolean;
  paused: boolean;
  revoke_on_violation: boolean;
  terms: string | null;
  terms_version: number | null;
  execution_provider: Provider | null;
  execution_model: string | null;
  structured_outputs: boolean | null;
  web_search: boolean | null;
  image_provider: 'openai'|'gemini'|null;
  image_model: string|null;
  file_access: 'none'|'all'|'selected';
};
type Provider = "openai" | "ollama" | "anthropic" | "gemini";
type Settings = {
  terms: string;
  guardModel: string;
  executionModel: string;
  termsVersion: number | null;
  guardProvider: Provider;
  executionProvider: Provider;
  structuredOutputs: boolean;
  webSearch: boolean;
  availability: Record<Provider, boolean>;
  additionalCredentials: { anthropic: boolean; gemini: boolean };
};
type Execution = {
  executionProvider: Provider;
  executionModel: string;
  structuredOutputs: boolean;
  webSearch: boolean;
  imageProvider: 'openai'|'gemini'|''|null;
  imageModel: string|null;
};
function ExecutionFields({
  value,
  onChange,
  availability,
  models,
  locked = false,
}: {
  locked?: boolean;
  value: Execution;
  onChange: (value: Execution) => void;
  availability: Record<Provider, boolean>;
  models: CatalogModel[];
}) {
  return (
    <fieldset className="border console-border rounded-xl p-4 grid gap-3">
      <legend className="font-semibold px-1">
        Execution model and capabilities
      </legend>
      {locked && <p className="text-sm console-muted">Capabilities are fixed when the endpoint is created. Choose models compatible with the enabled capabilities.</p>}
      <ModelSelect label="Execution model" models={models} availability={availability} provider={value.executionProvider} model={value.executionModel} onChange={entry=>onChange({...value,executionProvider:entry.provider as Provider,executionModel:entry.model,structuredOutputs:locked ? value.structuredOutputs : false,webSearch:locked ? value.webSearch : false})}/>
      <label className="flex gap-3 items-start">
        <input
          type="checkbox"
          className="console-checkbox mt-1"
          checked={value.structuredOutputs}
          disabled={locked}
          onChange={(e) =>
            onChange({ ...value, structuredOutputs: e.target.checked })
          }
        />
        <span>
          Structured outputs{" "}
          <span className="block text-sm console-muted">
            Enable only if this model supports JSON schema.
          </span>
        </span>
      </label>
      <label className="flex gap-3 items-start">
        <input
          type="checkbox"
          className="console-checkbox mt-1"
          checked={value.webSearch}
          disabled={locked || value.executionProvider === "ollama"}
          onChange={(e) => onChange({ ...value, webSearch: e.target.checked })}
        />
        <span>
          Web search{" "}
          <span className="block text-sm console-muted">
            Available for supported OpenAI, Anthropic and Gemini models; additional costs may apply.
          </span>
        </span>
      </label>
      <label className="flex gap-3 items-start"><input type="checkbox" className="console-checkbox mt-1" disabled={locked} checked={value.imageProvider!==null} onChange={e=>onChange({...value,imageProvider:e.target.checked?'':null,imageModel:e.target.checked?'':null})}/><span>Enable image generation</span></label>
      {value.imageProvider!==null&&<ModelSelect kind="image" label="Image model" models={models} availability={availability} provider={value.imageProvider} model={value.imageModel||''} onChange={entry=>onChange({...value,imageProvider:entry.provider as 'openai'|'gemini',imageModel:entry.model})}/>}
    </fieldset>
  );
}
function EndpointExecutionEditor({
  endpoint,
  availability,
  models,
  onSaved,
}: {
  endpoint: Endpoint;
  availability: Record<Provider, boolean>;
  models: CatalogModel[];
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState<Execution>({
    executionProvider: endpoint.execution_provider ?? "openai",
    executionModel: endpoint.execution_model ?? "",
    structuredOutputs: endpoint.structured_outputs ?? false,
    webSearch: endpoint.web_search ?? false,
    imageProvider: endpoint.image_provider ?? null,
    imageModel: endpoint.image_model ?? null,
  });
  const [message, setMessage] = useState("");
  useEffect(
    () =>
      setValue({
        executionProvider: endpoint.execution_provider ?? "openai",
        executionModel: endpoint.execution_model ?? "",
        structuredOutputs: endpoint.structured_outputs ?? false,
        webSearch: endpoint.web_search ?? false,
        imageProvider: endpoint.image_provider ?? null,
        imageModel: endpoint.image_model ?? null,
      }),
    [
      endpoint.execution_provider,
      endpoint.execution_model,
      endpoint.structured_outputs,
      endpoint.web_search,
      endpoint.image_provider,
      endpoint.image_model,
    ],
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!availability[value.executionProvider] || !models.some(m=>m.kind==='text'&&m.provider===value.executionProvider && m.model===value.executionModel)) { window.alert("Select an added execution model."); return; }
    try {
      const r = await fetch(
        "/api/endpoints/" + encodeURIComponent(endpoint.id),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(value),
        },
      );
      const data = await r.json();
      if (!r.ok) {
        window.alert(data.error || "Could not save execution settings");
        return;
      }
      await onSaved();
      setMessage("Execution settings saved.");
    } catch {
      window.alert("Could not save execution settings");
    }
  }
  return (
    <section className="mt-4">
      <form onSubmit={save} className="grid gap-3 mt-3">
        <p className="text-sm console-muted">File access: {endpoint.file_access === "all" ? "all context files" : endpoint.file_access === "selected" ? "selected context files" : "disabled"}. Create a new endpoint to change file access.</p>
        <ExecutionFields
          locked
          value={value}
          onChange={setValue}
          availability={availability}
          models={models}
        />
        <button className="btn btn-outline btn-sm">
          Save execution settings
        </button>
        <span role="status">{message}</span>
      </form>
    </section>
  );
}
function EndpointTerms({
  endpoint,
  onSaved,
}: {
  endpoint: Endpoint;
  onSaved: () => Promise<void>;
}) {
  const [terms, setTerms] = useState(endpoint.terms ?? "");
  const [message, setMessage] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const termsReview = useTermsReviewDialog();
  useEffect(() => setTerms(endpoint.terms ?? ""), [endpoint.terms]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setReviewing(true);
    try {
      let reviewToken: string | undefined;
      while (true) {
      const r = await fetch(
        "/api/endpoints/" + encodeURIComponent(endpoint.id),
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ terms, reviewToken }),
        },
      );
      const data = await r.json();
      if (r.status === 422 && Array.isArray(data.ambiguities) && typeof data.reviewToken === "string") {
        if (!await termsReview.ask(data.ambiguities, "save")) return;
        reviewToken = data.reviewToken;
        continue;
      }
      if (!r.ok) {
        window.alert(data.error || "Could not save terms");
        return;
      }
      await onSaved();
      setMessage("Terms saved.");
      break;
      }
    } catch {
      window.alert("Could not save terms");
    } finally { setReviewing(false); }
  }
  return (
    <section className="mt-3">
      {termsReview.dialog}
      <form onSubmit={save} className="grid gap-3 mt-3">
        <label>
          Usage terms
          <textarea
            className="textarea textarea-bordered w-full mt-1 min-h-32"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            maxLength={20000}
            required
          />
        </label>
        <button className="btn btn-outline btn-sm" type="submit" disabled={reviewing}>
          {reviewing ? "Checking terms…" : "Save terms"}
        </button>
        <span role="status">{message}</span>
      </form>
    </section>
  );
}
export default function Home() {
  const { data: session, isPending } = client.useSession();
  const termsReview = useTermsReviewDialog();
  const [tab, setTab] = useState<ConsoleTab>("endpoints");
  useEffect(() => {
    const url = new URL(window.location.href);
    const requested = url.searchParams.get("tab");
    const domain = url.searchParams.get("domain");
    if (domain) setActivityDomain(domain);
    if (requested && consoleTabs.includes(requested as ConsoleTab)) {
      setTab(requested as ConsoleTab);
      try { sessionStorage.setItem("usemyllm-console-tab", requested); } catch { /* Storage is optional. */ }
      url.searchParams.delete("tab");
      window.history.replaceState(window.history.state, "", url);
    } else try {
      const saved = sessionStorage.getItem("usemyllm-console-tab");
      if (saved && consoleTabs.includes(saved as ConsoleTab)) setTab(saved as ConsoleTab);
    } catch { /* Storage may be unavailable; keep the default tab. */ }
  }, []);
  function selectTab(next: ConsoleTab) {
    setTab(next);
    try { sessionStorage.setItem("usemyllm-console-tab", next); } catch { /* Tab navigation still works without storage. */ }
  }
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [domain, setDomain] = useState(""),
    [newTerms, setNewTerms] = useState(""),
    [showCreateEndpoint, setShowCreateEndpoint] = useState(false),
    [configuringEndpoint, setConfiguringEndpoint] = useState<string | null>(null),
    [showRevoked, setShowRevoked] = useState(false),
    [activityDomain, setActivityDomain] = useState(""),
    [revokeOnViolation, setRevokeOnViolation] = useState(false),
    [newExecution, setNewExecution] = useState<Execution>({
      executionProvider: "openai",
      executionModel: "gpt-6.1-sol",
      structuredOutputs: false,
      webSearch: false,
      imageProvider: null,
      imageModel: null,
    }),
    [error, setErrorState] = useState(""),
    [created, setCreated] = useState<{baseUrl:string;apiKey:string}|null>(null),
    [models, setModels] = useState<CatalogModel[]>([]),
    [contextFiles, setContextFiles] = useState<{id:string;filename:string;status:string}[]>([]),
    [fileAccess, setFileAccess] = useState<"none"|"all"|"selected">("none"),
    [selectedFiles, setSelectedFiles] = useState<string[]>([]),
    [endpoints, setEndpoints] = useState<Endpoint[]>([]),
    [endpointsLoading, setEndpointsLoading] = useState(true),
    [endpointsLoadFailed, setEndpointsLoadFailed] = useState(false),
    [settings, setSettings] = useState<Settings>({
      terms: "",
      guardModel: "gpt-6.1-sol",
      executionModel: "qwen3:0.6b",
      termsVersion: null,
      guardProvider: "openai",
      executionProvider: "ollama",
      structuredOutputs: false,
      webSearch: false,
      availability: { openai: false, ollama: false, anthropic: false, gemini: false },
      additionalCredentials: { anthropic: false, gemini: false },
    }),
    [creating, setCreating] = useState(false),
    [changingEndpoint, setChangingEndpoint] = useState<string | null>(null),
    [configured, setConfigured] = useState(false),
    [saved, setSaved] = useState("");
  function setError(message: string) {
    setErrorState(message);
    if (message) window.alert(message);
  }
  async function load() {
    setEndpointsLoading(true);
    setEndpointsLoadFailed(false);
    try {
    const [a, c, m, f] = await Promise.all([
      fetch("/api/endpoints"),
      fetch("/api/settings"),
      fetch("/api/models"),
      fetch("/api/context"),
    ]);
    if (!a.ok || !c.ok || !m.ok || !f.ok) {
      setEndpointsLoadFailed(true);
      setError(
        "This account is not authorized, or the database is unavailable.",
      );
      return;
    }
    setEndpoints(await a.json());
    setModels(await m.json());
    setContextFiles((await f.json()).files);
    const config: Settings = await c.json();
    setSettings(config);
    setConfigured(true);
    } catch {
      setEndpointsLoadFailed(true);
      setError("Could not load the console. Please check your connection and try again.");
    } finally {
      setEndpointsLoading(false);
    }
  }
  useEffect(() => {
    if (session) void load();
  }, [session]);
  function changeActivityDomain(domain: string) {
    setActivityDomain(domain);
    const url = new URL(window.location.href);
    if (domain) url.searchParams.set("domain", domain);
    else url.searchParams.delete("domain");
    window.history.replaceState(window.history.state, "", url);
  }
  function showDomainActivity(domain: string) {
    changeActivityDomain(domain);
    selectTab("activity");
  }
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const r = await client.signIn.email({ email, password });
      if (r.error) setError(r.error.message || "Sign in failed");
    } catch { setError("Sign in failed. Please check your connection and try again."); }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!settings.availability[newExecution.executionProvider] || !models.some(m=>m.kind==='text'&&m.provider===newExecution.executionProvider && m.model===newExecution.executionModel)) { setError("Select an added execution model."); return; }
    setCreating(true);
    try {
    let reviewToken: string | undefined;
    let confirmRevokeIds: string[] = [];
    while (true) {
      const r = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, terms: newTerms, revokeOnViolation, ...newExecution, fileAccess, fileIds:fileAccess === "selected" ? selectedFiles : [], confirmRevokeIds, reviewToken }),
      });
      const j = await r.json();
      if (r.status === 422 && Array.isArray(j.ambiguities) && typeof j.reviewToken === "string") {
        if (!await termsReview.ask(j.ambiguities, "create")) return;
        reviewToken = j.reviewToken;
        continue;
      }
      if (r.status === 409 && Array.isArray(j.confirmRevokeIds)) {
        if (!window.confirm("An active endpoint already exists for this domain. Creating a new one will revoke its current API key, and applications using that key will stop working. Continue?")) return;
        confirmRevokeIds = j.confirmRevokeIds;
        continue;
      }
      if (!r.ok) {
        setError(j.error || "Could not create endpoint");
        return;
      }
      setCreated({baseUrl:window.location.origin + j.basePath,apiKey:j.apiKey});
      setDomain("");
      setNewTerms("");
      setRevokeOnViolation(false);
      setFileAccess("none");
      setSelectedFiles([]);
      setShowCreateEndpoint(false);
      await load();
      break;
    }
    } catch { setError("Could not create endpoint. Please check your connection and try again."); } finally { setCreating(false); }
  }
  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
    if (!settings.availability[settings.guardProvider] || !models.some(m=>m.kind==='text'&&m.provider===settings.guardProvider && m.model===settings.guardModel)) { setError("Select an added guard model."); return; }
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || "Could not save settings");
        return;
      }
      setSettings(data);
      setConfigured(true);
      setSaved("Settings saved.");
    } catch {
      setError("Could not save settings");
    }
  }
  async function setEndpointPaused(endpoint: Endpoint, paused: boolean) {
    setChangingEndpoint(endpoint.id);
    try {
      const r = await fetch("/api/endpoints/" + encodeURIComponent(endpoint.id), {method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({paused})});
      if (!r.ok) {const data = await r.json(); setError(data.error || "Could not change endpoint status.");}
      else await load();
    } catch {setError("Could not change endpoint status. Please check your connection and try again.");} finally {setChangingEndpoint(null);}
  }
  async function setViolationAction(endpoint: Endpoint, revokeOnViolation: boolean) {
    setChangingEndpoint(endpoint.id);
    try {
      const r = await fetch("/api/endpoints/" + encodeURIComponent(endpoint.id), {method: "PATCH", headers: {"Content-Type": "application/json"}, body: JSON.stringify({revokeOnViolation})});
      if (!r.ok) {const data = await r.json(); setError(data.error || "Could not change violation action.");}
      else await load();
    } catch {setError("Could not change violation action. Please check your connection and try again.");} finally {setChangingEndpoint(null);}
  }
  async function revoke(id: string, domain: string) {
    if (!confirm(`Revoke the endpoint key for ${domain}? Applications using this key will lose access.`)) return;
    try {
    const r = await fetch("/api/endpoints/" + encodeURIComponent(id), {
      method: "DELETE",
    });
    if (!r.ok) setError("Could not revoke the key");
    else { setConfiguringEndpoint(null); await load(); }
    } catch { setError("Could not revoke the key. Please check your connection and try again."); }
  }
  return (
    <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10">
      <ConsoleHeader signedIn={!!session} />
      {isPending ? (
        <p className="py-10">Loading…</p>
      ) : !session ? (
        <div className="max-w-md mx-auto mt-20 card console-card border shadow-sm">
          <div className="card-body">
            <div className="console-accent">
              <FiShield size={25} />
            </div>
            <h1 className="card-title text-3xl">Welcome back.</h1>
            <p className="console-muted">
              Sign in with the administrator account configured for this
              deployment.
            </p>
            <form onSubmit={login} className="grid gap-3 mt-4">
              <label>
                Email
                <input
                  className="input input-bordered w-full mt-1"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
              <label>
                Password
                <input
                  className="input input-bordered w-full mt-1"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
              <button className="btn console-primary">Sign in</button>
            </form>
            {error && (
              <p className="console-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="py-12">
            <p className="console-accent uppercase tracking-widest text-xs font-bold">
              Private workspace
            </p>
            <h1 className="console-page-title mt-3">
              Your models. <span>Your rules.</span>
            </h1>
            <p className="console-muted mt-3">
              Manage application access and review request activity.
            </p>
          </div>
          {error && (
            <div role="alert" className="alert alert-error mb-5">
              {error}
            </div>
          )}
          {termsReview.dialog}
          {created && <EndpointCreatedDialog baseUrl={created.baseUrl} apiKey={created.apiKey} onClose={()=>setCreated(null)}/>}
          <div className="console-workspace">
            <label className="console-mobile-nav">
              <span>Console section</span>
              <select className="select select-bordered w-full" value={tab} onChange={event => selectTab(event.target.value as ConsoleTab)} aria-controls={`console-panel-${tab}`}>
                <option value="endpoints">Endpoints</option>
                <option value="guard">Guard</option>
                <option value="context">Context files</option>
                <option value="models">Models</option>
                <option value="activity">Activity</option>
              </select>
            </label>
            <div role="tablist" aria-label="Console sections" aria-orientation="vertical" className="console-tabs" onKeyDown={event => {
              const tabs = consoleTabs;
              const current = tabs.indexOf(tab);
              let next = current;
              if (event.key === "ArrowDown") next = (current + 1) % tabs.length;
              else if (event.key === "ArrowUp") next = (current + tabs.length - 1) % tabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = tabs.length - 1;
              else return;
              event.preventDefault(); selectTab(tabs[next]);
              (event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next])?.focus();
            }}>
              {([
                { id: "endpoints", label: "Endpoints", Icon: FiKey },
                { id: "guard", label: "Guard", Icon: FiShield },
                { id: "context", label: "Context files", Icon: FiFileText },
                { id: "models", label: "Models", Icon: FiCpu },
                { id: "activity", label: "Activity", Icon: FiActivity },
              ] as const).map(({ id, label, Icon }) => <button key={id} type="button" role="tab" id={`console-tab-${id}`} aria-selected={tab === id} aria-controls={`console-panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => selectTab(id)}><Icon aria-hidden="true" />{label}</button>)}
            </div>
            <div className="console-workspace-content">
              <div role="tabpanel" id="console-panel-endpoints" aria-label="Endpoints" hidden={tab !== "endpoints"} tabIndex={0}>
          {!configuringEndpoint && <>
          {!showCreateEndpoint && <div className="mb-6"><button type="button" className="btn btn-lg console-primary" aria-expanded={false} aria-controls="create-endpoint-form" onClick={() => setShowCreateEndpoint(true)}><FiKey aria-hidden="true" /> Create an endpoint</button></div>}
          {showCreateEndpoint && (
          <div className="mb-6">
            <section id="create-endpoint-form" className="card console-card console-form-panel border h-fit">
              <div className="card-body">
                <div className="flex items-center gap-2">
                  <FiKey size={24} />
                  <h2 className="card-title">Create an endpoint</h2>
                </div>
                <p className="console-muted">
                  One key per application. Use a hostname or localhost for local
                  development. Creating another endpoint for the same hostname
                  revokes its existing keys. The www and non-www forms are treated as the same hostname.
                </p>
                <form onSubmit={create} className="grid gap-3 mt-2">
                  <input
                    className="input input-bordered w-full"
                    placeholder="example.com or localhost"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    required
                  />
                  <label>
                    Usage terms
                    <textarea
                      className="textarea textarea-bordered w-full mt-1 min-h-32"
                      value={newTerms}
                      onChange={(e) => setNewTerms(e.target.value)}
                      maxLength={20000}
                      required
                      placeholder="Describe allowed uses for this endpoint"
                    />
                    <span className="block text-sm console-muted">The guard model reviews these terms for ambiguity before the endpoint is created. Its review can make mistakes.</span>
                  </label>
                  <label className="flex items-start gap-3"><input type="checkbox" className="console-checkbox mt-1" checked={revokeOnViolation} onChange={e => setRevokeOnViolation(e.target.checked)} /><span>Revoke the key on a terms violation<span className="block text-sm console-muted">By default, a violation pauses the endpoint so you can re-enable it. Select this to permanently revoke the key instead.</span></span></label>
                  <ExecutionFields
                    value={newExecution}
                    onChange={setNewExecution}
                    availability={settings.availability}
                    models={models}
                  />
                  <fieldset className="border console-border rounded-xl p-4 grid gap-3">
                    <legend className="font-semibold px-1">Context files</legend>
                    <label className="flex items-center gap-3"><input type="checkbox" className="console-checkbox" checked={fileAccess !== "none"} onChange={e => setFileAccess(e.target.checked ? "all" : "none")} /> Allow file inputs</label>
                    <p className="text-sm console-muted">Apps can list and use the PDFs you select. The provider may receive a file even if access is denied. Apps cannot upload files. Choose a model that supports PDFs. The guard screens the request text, not the file contents.</p>
                    {fileAccess !== "none" && <>
                      <label className="flex items-center gap-3"><input type="radio" className="console-radio" name="file-access" checked={fileAccess === "all"} onChange={() => setFileAccess("all")} /> All files, including future uploads</label>
                      <label className="flex items-center gap-3"><input type="radio" className="console-radio" name="file-access" checked={fileAccess === "selected"} onChange={() => setFileAccess("selected")} /> Only selected files</label>
                      {fileAccess === "selected" && <div className="grid gap-2 pl-6">{contextFiles.filter(f => f.status === "ready").map(f => <label key={f.id} className="flex items-center gap-3"><input type="checkbox" className="console-checkbox" checked={selectedFiles.includes(f.id)} onChange={e => setSelectedFiles(e.target.checked ? [...selectedFiles, f.id] : selectedFiles.filter(id => id !== f.id))} />{f.filename}</label>)}{!contextFiles.some(f => f.status === "ready") && <p className="text-sm console-muted">No PDFs are ready. Add files in the Context files tab first.</p>}</div>}
                    </>}
                  </fieldset>
                  <button
                    className="btn console-primary"
                    disabled={!configured || creating}
                  >
                    {creating ? "Checking terms…" : "Create endpoint"}
                  </button>
                  <button type="button" className="btn btn-outline" disabled={creating} onClick={() => setShowCreateEndpoint(false)}>Cancel</button>
                </form>
              </div>
            </section>

          </div>
          )}
          {!showCreateEndpoint && <section className="card console-card border mb-6">
            <div className="card-body">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="card-title">Endpoints</h2>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="console-checkbox" checked={showRevoked} onChange={event => setShowRevoked(event.target.checked)} /> Show revoked keys</label>
              </div>
              {endpointsLoading && <p className="flex items-center gap-2 console-muted" role="status"><span className="loading loading-spinner loading-sm" aria-hidden="true" /> Loading endpoints…</p>}
              {!endpointsLoading && endpointsLoadFailed && <div role="alert" className="console-error">Could not load endpoints. <button type="button" className="underline" onClick={() => void load()}>Retry</button></div>}
              {!endpointsLoading && !endpointsLoadFailed && !endpoints.some(e => showRevoked || !e.revoked) && (
                <p className="console-muted">{endpoints.length ? "No active or paused endpoints." : "No endpoints yet."}</p>
              )}
              {!endpointsLoading && !endpointsLoadFailed && endpoints.filter(e => showRevoked || !e.revoked).sort((a, b) => Number(a.revoked) - Number(b.revoked)).map((e) => (
                <div key={e.id} className="border-t console-border console-endpoint-row">
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0"><button type="button" className="endpoint-activity-link" onClick={() => showDomainActivity(e.domain)} aria-label={`View activity for ${e.domain}`}><EndpointFavicon domain={e.domain}/><strong className={`break-all${!e.revoked && !e.paused ? " console-active-domain" : ""}`}>{e.domain}</strong></button>{e.revoked && <span className="console-badge">Revoked</span>}</div>
                    <div className="flex items-center gap-3">
                      {!e.revoked && e.paused && <span className="console-badge">Paused</span>}
                      {!e.revoked && <label className="console-endpoint-switch"><input type="checkbox" role="switch" disabled={changingEndpoint === e.id} checked={!e.paused} onChange={event => void setEndpointPaused(e, !event.target.checked)} aria-label={`Enable endpoint for ${e.domain}`} /><span aria-hidden="true" /></label>}
                    </div>
                  </div>
                  <div className="grid gap-1 mt-3 text-sm console-muted">
                    <p className="flex items-center gap-2"><RiAiGenerateText size={18} aria-hidden="true" /><span><strong>Execution model:</strong> {e.execution_provider && e.execution_model ? `${e.execution_provider} · ${e.execution_model}` : "Not configured"}</span></p>
                    <p className="flex items-center gap-2"><LuImage size={18} aria-hidden="true" /><span><strong>Image model:</strong> {e.image_provider && e.image_model ? `${e.image_provider} · ${e.image_model}` : "Not enabled"}</span></p>
                    <div className="mt-2"><strong>Capabilities:</strong><ul className="flex flex-wrap gap-x-4 gap-y-1 mt-1">{([
                      ["Structured outputs", e.structured_outputs === true],
                      ["Web search", e.execution_provider !== "ollama" && e.web_search === true],
                      ["Image generation", !!(e.image_provider && e.image_model)],
                      ["File inputs", e.file_access !== "none" && e.execution_provider !== "ollama"],
                    ] as const).map(([label, enabled]) => <li key={label} className="flex items-center gap-1">{enabled ? <FiCheck className="console-success" aria-hidden="true" /> : <FiX aria-hidden="true" />}<span>{label}</span><span className="sr-only">{enabled ? " available" : " unavailable"}</span></li>)}</ul></div>
                  </div>
                  {!e.revoked && <button type="button" className="btn btn-sm btn-outline mt-3" onClick={() => setConfiguringEndpoint(e.id)}>Configure</button>}
                </div>
              ))}
            </div>
          </section>}
          </>}
          {endpoints.filter(e => e.id === configuringEndpoint && !e.revoked).map(e => (
            <section key={e.id} className="card console-card console-form-panel border mb-6" aria-labelledby="configure-endpoint-title">
              <div className="card-body">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="configure-endpoint-title" className="card-title">Configure endpoint</h2>
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => setConfiguringEndpoint(null)}>Back to endpoints</button>
                </div>
                <div className="flex items-center gap-2"><EndpointFavicon domain={e.domain} /><strong className="break-all">{e.domain}</strong></div>
                <p className="console-muted text-sm break-all">Endpoint ID: {e.id}</p>
                <div><button type="button" className="btn btn-sm btn-outline console-revoke mt-3" onClick={() => revoke(e.id, e.domain)}><IoMdClose aria-hidden="true" /> Revoke key</button></div>
                <label className="flex items-center gap-3 mt-3 text-sm"><input type="checkbox" className="console-checkbox" disabled={changingEndpoint === e.id} checked={e.revoke_on_violation} onChange={event => void setViolationAction(e, event.target.checked)} /> Revoke the key on a terms violation (otherwise pause)</label>
                <EndpointTerms endpoint={e} onSaved={load} />
                <EndpointExecutionEditor endpoint={e} availability={settings.availability} models={models} onSaved={load} />
              </div>
            </section>
          ))}
              </div>
              <div role="tabpanel" id="console-panel-guard" aria-label="Guard" hidden={tab !== "guard"} tabIndex={0}>
            <section
              className="card console-card console-form-panel border h-fit"
              aria-labelledby="settings-title"
            >
              <div className="card-body">
                <div className="flex items-center gap-2">
                  <FiShield size={24} />
                  <h2 id="settings-title" className="card-title">
                    Guard settings
                  </h2>
                </div>
                <p className="console-muted">
                  The guard checks each request against the endpoint’s usage terms.
                  If it finds a violation, the response is withheld and the endpoint’s
                  is paused by default, or its API key is revoked if you chose that option.
                </p>
                <form onSubmit={saveSettings} className="grid gap-4 mt-3">
                  <ModelSelect label="Guard model" models={models} availability={settings.availability} provider={settings.guardProvider} model={settings.guardModel} onChange={entry=>setSettings({...settings,guardProvider:entry.provider as Provider,guardModel:entry.model})}/>
                  <div>
                    <button className="btn console-primary">
                      Save settings
                    </button>
                    {saved && (
                      <span className="ml-3 console-accent" role="status">
                        {saved}
                      </span>
                    )}
                  </div>
                </form>
              </div>
            </section>
              </div>
              <div role="tabpanel" id="console-panel-context" aria-label="Context files" hidden={tab !== "context"} tabIndex={0}>
                <ContextManager onFilesChanged={files => {
                  setContextFiles(files);
                  const ready = new Set(files.filter(file => file.status === "ready").map(file => file.id));
                  setSelectedFiles(current => current.filter(id => ready.has(id)));
                }} />
              </div>
              <div role="tabpanel" id="console-panel-models" aria-label="Models" hidden={tab !== "models"} tabIndex={0}>
                <div className="mb-6"><h2 className="text-2xl font-bold">Models</h2><p className="console-muted mt-2">Add, test and manage pricing for models from your configured providers.</p></div>
          {configured && (
            <section className="card console-card border mb-6" aria-labelledby="provider-status-title">
              <div className="card-body">
                <h2 id="provider-status-title" className="card-title">Model provider status</h2>
                <p className="console-muted">Status checks whether a configuration value is present; it does not verify connectivity or model access.</p>
                <ul className="provider-status-list">
                  {([
                    { name: 'OpenAI', configured: settings.availability.openai, variable: 'OPENAI_API_KEY', supported: true },
                    { name: 'Anthropic', configured: settings.availability.anthropic, variable: 'ANTHROPIC_API_KEY', supported: true },
                    { name: 'Gemini', configured: settings.availability.gemini, variable: 'GEMINI_API_KEY', supported: true },
                  ] as const).map(provider => <li key={provider.name}>
                    <strong>{provider.name}</strong>
                    {provider.configured ? <span className="console-success font-semibold">Active</span> : <span className="provider-help"><button type="button" aria-describedby={`help-${provider.name}`} className="provider-help-button">Not configured <span aria-hidden="true">ⓘ</span></button><span className="provider-tooltip" id={`help-${provider.name}`} role="tooltip">Set {provider.variable}.</span></span>}
                  </li>)}
                </ul>
              </div>
            </section>
          )}
                {configured ? <ModelCatalog models={models} availability={settings.availability} onChanged={async () => {
                  const response = await fetch("/api/models", { cache: "no-store" });
                  if (!response.ok) throw new Error("Could not refresh models.");
                  setModels(await response.json());
                }} /> : <p>Loading models…</p>}
              </div>
              <div role="tabpanel" id="console-panel-activity" aria-label="Activity" hidden={tab !== "activity"} tabIndex={0}>
                <ActivityList active={tab === "activity"} domain={activityDomain} onDomainChange={changeActivityDomain} endpointDomains={endpoints.map(e => e.domain)} />
              </div>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
