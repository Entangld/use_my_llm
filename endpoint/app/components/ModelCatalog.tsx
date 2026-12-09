"use client";
import { useEffect, useState } from "react";
import ModelTestDialog from "./ModelTestDialog";
import { compareModelPrices } from "../../lib/model-pricing";
import PriceBadge from "./PriceBadge";

export type CatalogModel = {
  provider: string;
  model: string;
  inputPrice: number;
  outputPrice: number;
};
type Provider = "openai" | "anthropic" | "gemini";
const names: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
};
export default function ModelCatalog({
  models,
  availability,
  onChanged,
  initialProvider,
}: {
  models: CatalogModel[];
  availability: Record<string, boolean>;
  onChanged: () => Promise<void>;
  initialProvider?: Provider;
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
  const [testEntry, setTestEntry] = useState<CatalogModel | null>(null);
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
    try {
      await requestTest({
        provider,
        model,
        structuredOutputs: false,
        webSearch: false,
        prompt: "Reply with the single word OK.",
      });
      setTested(true);
      setMessage("Model test passed. Choose how to provide pricing.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Model test failed.");
    } finally {
      setBusy(false);
    }
  }
  async function lookup() {
    setBusy(true);
    setMessage("");
    setPricing("");
    try {
      const result = await requestTest({
        provider,
        model,
        structuredOutputs: true,
        webSearch: true,
        prompt: `Search the web for current standard API pricing for ${names[provider]} model ${model}. Use the provider's official pricing page. In the JSON answer field put a JSON-encoded object with numeric input_price and output_price in US dollars per million tokens, and source_url in the source_url field. Do not guess if unavailable.`,
      });
      const json = JSON.parse(result.output),
        answer =
          typeof json.answer === "string"
            ? JSON.parse(json.answer)
            : json.answer;
      if (
        typeof answer?.input_price !== "number" ||
        typeof answer?.output_price !== "number" ||
        answer.input_price < 0 ||
        answer.output_price < 0
      )
        throw Error("Pricing could not be identified. Enter it manually.");
      setInput(String(answer.input_price));
      setOutput(String(answer.output_price));
      setPricing(
        `Suggested by the model; verify against the provider before saving. Source: ${json.source_url || result.links?.[0] || "not provided"}`,
      );
    } catch (error) {
      setMessage(
        (error instanceof Error ? error.message : "Pricing lookup failed.") +
          " You can enter pricing manually.",
      );
    } finally {
      setBusy(false);
    }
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
          inputPrice: Number(input),
          outputPrice: Number(output),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not add model.");
      setModel("");
      setInput("");
      setOutput("");
      setTested(false);
      setPricing("");
      setMessage("Model added.");
      await onChanged();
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
          Prices are in USD per million tokens; they are informational and do
          not set provider charges.
        </p>
        <p className="console-muted text-sm">
          Price indicators and sorting use the combined cost of one million
          input and one million output tokens. The color moves from green at $0
          to red at $100 or more on a logarithmic scale. Actual costs depend on usage.
        </p>
        <div className="model-catalog-layout">
          <section
            className="model-catalog-form"
            aria-labelledby="add-model-title"
          >
            <h3 id="add-model-title" className="font-semibold mb-3">
              Add and test a model
            </h3>
            <form className="grid gap-3" onSubmit={verify}>
              <label>
                Provider
                <select
                  className="select select-bordered w-full mt-1"
                  value={provider}
                  onChange={(e) => {
                    setProvider(e.target.value as Provider);
                    setTested(false);
                    setPricing("");
                    setInput("");
                    setOutput("");
                  }}
                >
                  {(Object.keys(names) as Provider[]).map((p) => (
                    <option key={p} value={p} disabled={!availability[p]}>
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
                  value={model}
                  maxLength={200}
                  required
                  onChange={(e) => {
                    setModel(e.target.value);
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
              <button
                className="btn btn-outline"
                disabled={busy || !availability[provider]}
              >
                {busy ? "Please wait…" : "Test model"}
              </button>
            </form>
            {tested && (
              <form className="grid gap-3 mt-2" onSubmit={save}>
                <p>
                  Would you like this model to look up its pricing, or enter it
                  manually?
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy}
                    onClick={() => void lookup()}
                  >
                    Look up pricing with this model
                  </button>
                </div>
                <p className="console-muted text-sm">
                  Lookup uses web search and may incur charges. Results can be
                  inaccurate; verify them with the provider.
                </p>
                {pricing && <p className="console-muted text-sm">{pricing}</p>}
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
                <button className="btn console-primary" disabled={busy}>
                  {busy ? "Saving…" : "Add model"}
                </button>
              </form>
            )}
            {message && <p role="status">{message}</p>}
            {testEntry && (
              <ModelTestDialog
                provider={testEntry.provider as Provider}
                models={[testEntry.model]}
                onClose={() => setTestEntry(null)}
              />
            )}
          </section>
          <section
            className="model-catalog-list"
            aria-labelledby="added-models-title"
          >
            <h3 id="added-models-title" className="font-semibold">
              Available models
            </h3>
            {models.length === 0 && (
              <p className="console-muted mt-2">No models added yet.</p>
            )}
            <div className="grid gap-3 mt-4">
              {[...models].sort(compareModelPrices).map((entry) => {
                const id = entry.provider + "\0" + entry.model;
                return (
                  <div key={id} className="console-surface rounded-xl p-4">
                    <div className="flex items-center gap-2"><strong>
                      {names[entry.provider as Provider] || entry.provider} ·{" "}
                      {entry.model}
                    </strong><PriceBadge model={entry}/></div>
                    {editing === id ? (
                      <form
                        className="grid gap-2 mt-2"
                        onSubmit={(e) => void saveEdit(e, entry)}
                      >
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
                        <div>
                          <button
                            className="btn btn-outline btn-sm"
                            disabled={busy}
                          >
                            Save pricing
                          </button>{" "}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditing("")}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="console-muted">
                          Input ${entry.inputPrice} · Output $
                          {entry.outputPrice} per million tokens
                        </p>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setEditing(id);
                              setEditInput(String(entry.inputPrice));
                              setEditOutput(String(entry.outputPrice));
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
        </div>
      </div>
    </section>
  );
}
