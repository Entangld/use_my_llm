"use client";
import { useEffect, useState } from "react";
import { createAuthClient } from "better-auth/react";
import { FiShield, FiKey } from "react-icons/fi";
import ConsoleHeader from "./components/ConsoleHeader";
import ModelTestDialog from "./components/ModelTestDialog";
import EndpointCreatedDialog from "./components/EndpointCreatedDialog";
const client = createAuthClient();
type Endpoint = {
  id: string;
  domain: string;
  revoked: boolean;
  terms: string | null;
  terms_version: number | null;
  execution_provider: Provider | null;
  execution_model: string | null;
  structured_outputs: boolean | null;
  web_search: boolean | null;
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
};
function ExecutionFields({
  value,
  onChange,
  availability,
}: {
  value: Execution;
  onChange: (value: Execution) => void;
  availability: Record<Provider, boolean>;
}) {
  return (
    <fieldset className="border console-border rounded-xl p-4 grid gap-3">
      <legend className="font-semibold px-1">
        Execution model and capabilities
      </legend>
      <label>
        Provider
        <select
          className="select select-bordered w-full mt-1"
          value={value.executionProvider}
          onChange={(e) => {
            const executionProvider = e.target.value as Provider;
            onChange({
              executionProvider,
              executionModel:
                executionProvider === "openai" ? "gpt-6.1-sol" : executionProvider === "ollama" ? "qwen3:0.6b" : "",
              structuredOutputs: false,
              webSearch: false,
            });
          }}
        >
          <option value="openai" disabled={!availability.openai}>
            OpenAI{!availability.openai ? " (not configured)" : ""}
          </option>
          {value.executionProvider === "ollama" && <option value="ollama" disabled>Ollama (previously configured)</option>}
          <option value="anthropic" disabled={!availability.anthropic}>Anthropic{!availability.anthropic ? " (not configured)" : ""}</option>
          <option value="gemini" disabled={!availability.gemini}>Gemini{!availability.gemini ? " (not configured)" : ""}</option>
        </select>
      </label>
      <label>
        Model identifier
        <input
          className="input input-bordered w-full mt-1"
          value={value.executionModel}
          maxLength={200}
          required
          onChange={(e) =>
            onChange({
              ...value,
              executionModel: e.target.value,
              structuredOutputs: false,
              webSearch: false,
            })
          }
        />
      </label>
      <label className="flex gap-3 items-start">
        <input
          type="checkbox"
          className="console-checkbox mt-1"
          checked={value.structuredOutputs}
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
          disabled={value.executionProvider === "ollama"}
          onChange={(e) => onChange({ ...value, webSearch: e.target.checked })}
        />
        <span>
          Web search{" "}
          <span className="block text-sm console-muted">
            Available for supported OpenAI, Anthropic and Gemini models; additional costs may apply.
          </span>
        </span>
      </label>
    </fieldset>
  );
}
function EndpointExecutionEditor({
  endpoint,
  availability,
  onSaved,
}: {
  endpoint: Endpoint;
  availability: Record<Provider, boolean>;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState<Execution>({
    executionProvider: endpoint.execution_provider ?? "openai",
    executionModel: endpoint.execution_model ?? "",
    structuredOutputs: endpoint.structured_outputs ?? false,
    webSearch: endpoint.web_search ?? false,
  });
  const [message, setMessage] = useState("");
  useEffect(
    () =>
      setValue({
        executionProvider: endpoint.execution_provider ?? "openai",
        executionModel: endpoint.execution_model ?? "",
        structuredOutputs: endpoint.structured_outputs ?? false,
        webSearch: endpoint.web_search ?? false,
      }),
    [
      endpoint.execution_provider,
      endpoint.execution_model,
      endpoint.structured_outputs,
      endpoint.web_search,
    ],
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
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
    <details className="mt-3">
      <summary className="cursor-pointer font-semibold">
        Execution model · {endpoint.execution_model || "not configured"}
      </summary>
      <form onSubmit={save} className="grid gap-3 mt-3">
        <ExecutionFields
          value={value}
          onChange={setValue}
          availability={availability}
        />
        <button className="btn btn-outline btn-sm">
          Save execution settings
        </button>
        <span role="status">{message}</span>
      </form>
    </details>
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
  useEffect(() => setTerms(endpoint.terms ?? ""), [endpoint.terms]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      const r = await fetch(
        "/api/endpoints/" + encodeURIComponent(endpoint.id),
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ terms }),
        },
      );
      const data = await r.json();
      if (!r.ok) {
        window.alert(data.error || "Could not save terms");
        return;
      }
      await onSaved();
      setMessage("Terms saved.");
    } catch {
      window.alert("Could not save terms");
    }
  }
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-semibold">
        Usage terms
        {endpoint.terms_version
          ? " · version " + endpoint.terms_version
          : " · not set"}
      </summary>
      <form onSubmit={save} className="grid gap-3 mt-3">
        <label>
          Terms
          <textarea
            className="textarea textarea-bordered w-full mt-1 min-h-32"
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            maxLength={20000}
            required
          />
        </label>
        <button className="btn btn-outline btn-sm" type="submit">
          Save terms
        </button>
        <span role="status">{message}</span>
      </form>
    </details>
  );
}
export default function Home() {
  const { data: session, isPending } = client.useSession();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [domain, setDomain] = useState(""),
    [newTerms, setNewTerms] = useState(""),
    [newExecution, setNewExecution] = useState<Execution>({
      executionProvider: "openai",
      executionModel: "gpt-6.1-sol",
      structuredOutputs: false,
      webSearch: false,
    }),
    [error, setErrorState] = useState(""),
    [created, setCreated] = useState<{baseUrl:string;apiKey:string}|null>(null),
    [endpoints, setEndpoints] = useState<Endpoint[]>([]),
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
    [testProvider, setTestProvider] = useState<Provider | null>(null),
    [configured, setConfigured] = useState(false),
    [saved, setSaved] = useState("");
  function setError(message: string) {
    setErrorState(message);
    if (message) window.alert(message);
  }
  async function load() {
    try {
    const [a, c] = await Promise.all([
      fetch("/api/endpoints"),
      fetch("/api/settings"),
    ]);
    if (!a.ok || !c.ok) {
      setError(
        "This account is not authorized, or the database is unavailable.",
      );
      return;
    }
    setEndpoints(await a.json());
    const config: Settings = await c.json();
    setSettings(config);
    setConfigured(true);
    } catch {
      setError("Could not load the console. Please check your connection and try again.");
    }
  }
  useEffect(() => {
    if (session) void load();
  }, [session]);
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
    try {
    let confirmRevokeIds: string[] = [];
    while (true) {
      const r = await fetch("/api/endpoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, terms: newTerms, ...newExecution, confirmRevokeIds }),
      });
      const j = await r.json();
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
      await load();
      break;
    }
    } catch { setError("Could not create endpoint. Please check your connection and try again."); }
  }
  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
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
  async function revoke(id: string) {
    if (!confirm("Revoke this endpoint key?")) return;
    try {
    const r = await fetch("/api/endpoints/" + encodeURIComponent(id), {
      method: "DELETE",
    });
    if (!r.ok) setError("Could not revoke the key");
    else await load();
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
                    {provider.configured ? <button type="button" className="provider-test-button" onClick={()=>setTestProvider(provider.name.toLowerCase() as Provider)} aria-label={`Test ${provider.name} model`}>Configured · Test</button> : <span className="provider-help"><button type="button" aria-describedby={`help-${provider.name}`} className="provider-help-button">Not configured <span aria-hidden="true">ⓘ</span></button><span className="provider-tooltip" id={`help-${provider.name}`} role="tooltip">Set {provider.variable}.</span></span>}
                  </li>)}
                </ul>
              </div>
            </section>
          )}
          {testProvider && <ModelTestDialog key={testProvider} provider={testProvider} models={Array.from(new Set([...(settings.guardProvider===testProvider?[settings.guardModel]:[]),...endpoints.filter(e=>e.execution_provider===testProvider).map(e=>e.execution_model || '')].filter(Boolean)))} onClose={()=>setTestProvider(null)}/>}
          {created && <EndpointCreatedDialog baseUrl={created.baseUrl} apiKey={created.apiKey} onClose={()=>setCreated(null)}/>}
          <div className="grid lg:grid-cols-2 gap-6 mb-6">
            <section className="card console-card console-form-panel border h-fit">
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
                  </label>
                  <ExecutionFields
                    value={newExecution}
                    onChange={setNewExecution}
                    availability={settings.availability}
                  />
                  <button
                    className="btn console-primary"
                    disabled={!configured}
                  >
                    Create endpoint
                  </button>
                </form>
              </div>
            </section>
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
                  The guard screens each request against that endpoint’s usage
                  terms before it reaches the execution model. If the prompt
                  violates the terms the API key is immediately revoked allowing
                  for no further requests
                </p>
                <form onSubmit={saveSettings} className="grid gap-4 mt-3">
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="font-semibold">
                      Guard provider
                      <select
                        className="select select-bordered w-full mt-1"
                        value={settings.guardProvider}
                        onChange={(e) => {
                          const provider = e.target.value as Provider;
                          setSettings({
                            ...settings,
                            guardProvider: provider,
                            guardModel:
                              provider === "openai" ? "gpt-6.1-sol" : provider === "ollama" ? "qwen3:0.6b" : "",
                          });
                        }}
                      >
                        <option
                          value="openai"
                          disabled={
                            !settings.availability.openai &&
                            settings.guardProvider !== "openai"
                          }
                        >
                          OpenAI
                          {!settings.availability.openai
                            ? " (not configured)"
                            : ""}
                        </option>
                        {settings.guardProvider === "ollama" && <option value="ollama" disabled>Ollama (previously configured)</option>}
                        <option value="anthropic" disabled={!settings.availability.anthropic && settings.guardProvider !== "anthropic"}>Anthropic{!settings.availability.anthropic ? " (not configured)" : ""}</option>
                        <option value="gemini" disabled={!settings.availability.gemini && settings.guardProvider !== "gemini"}>Gemini{!settings.availability.gemini ? " (not configured)" : ""}</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="font-semibold">
                      Guard model identifier
                      <input
                        className="input input-bordered w-full mt-1"
                        value={settings.guardModel}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            guardModel: e.target.value,
                          })
                        }
                        maxLength={200}
                        required
                      />
                      <span className="block text-sm font-normal console-muted mt-1">
                        Model used by the selected guard provider.
                      </span>
                    </label>
                  </div>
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
          <section className="card console-card border mb-6">
            <div className="card-body">
              <h2 className="card-title">Endpoints</h2>
              {!endpoints.length && (
                <p className="console-muted">No endpoints yet.</p>
              )}
              {endpoints.map((e) => (
                <div key={e.id} className="border-t console-border py-4">
                  <div className="flex justify-between gap-3">
                    <strong>{e.domain}</strong>
                    <span className="console-badge">
                      {e.revoked ? "Revoked" : "Active"}
                    </span>
                  </div>
                  <p className="console-muted text-sm break-all mt-1">{e.id}</p>
                  <EndpointTerms endpoint={e} onSaved={load} />
                  <EndpointExecutionEditor
                    endpoint={e}
                    availability={settings.availability}
                    onSaved={load}
                  />
                  {!e.revoked && (
                    <button
                      className="btn btn-sm btn-outline console-revoke mt-3"
                      onClick={() => revoke(e.id)}
                    >
                      Revoke key
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
          <a className="btn console-primary" href="/activity">
            View request activity
          </a>
        </>
      )}
    </main>
  );
}
