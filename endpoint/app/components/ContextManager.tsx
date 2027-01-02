"use client";

import { useEffect, useRef, useState } from "react";
import { FiFileText, FiSliders, FiUpload } from "react-icons/fi";
import FileModelDropdown from "./FileModelDropdown";
import ModelSelect from "./ModelSelect";
import { RiMoneyDollarCircleLine } from "react-icons/ri";
import Link from "next/link";
import ContextMapPanel from "./ContextMapPanel";
import ContextFileMap from "./ContextFileMap";
import ContextMapProgress from "./ContextMapProgress";

const chunkSize = 1024 * 1024;
const providers = ["openai", "anthropic", "gemini"] as const;
type Provider = (typeof providers)[number];
type ModelEstimate = {
  provider: Provider;
  model: string;
  countModel: string | null;
  inputTokens: number | null;
  error: string | null;
  computing: boolean;
  estimatedCost: number | null;
  context: string;
  countedAt: string | null;
};
type MapData = {
  updated_at: string;
  enabled: boolean;
  map_type: "page" | "domain" | "domain_v2";
  domains: {
    name: string;
    start_page: number;
    end_page: number;
    topics: ({ name: string; start_page: number; end_page: number } | string)[];
  }[];
  provider: string;
  model: string;
  status: "computing" | "ready" | "failed";
  page_count: number;
  detailed: boolean;
  reviewed_domains: number;
  total_domains: number;
  current_domain: string | null;
  completed_pages: number;
  reviewed_topics: number;
  total_topics: number;
  phase: "index" | "review";
  input_tokens: number | string | null;
  error: string | null;
  pages: { page: number; summary: string; topics: string[] }[];
};
type CatalogModel = {
  provider: Provider;
  model: string;
  kind: "text" | "image";
  inputPrice: number;
  outputPrice: number;
  longContextPricing: {
    mode: "none" | "tier";
    threshold?: number;
    inputPrice?: number | null;
  } | null;
};
type StoredFile = {
  file_model: {
    provider: Provider;
    model: string;
    thresholdPercent: number | null;
  } | null;
  page_map: MapData | null;
  page_count: number | null;
  model_estimates: ModelEstimate[];
  id: string;
  filename: string;
  size_bytes: number;
  status: "uploading" | "ready";
  providers: { provider: Provider; fileId: string; expiresAt: string | null }[];
};
const labels: Record<Provider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
};

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : "The request failed. Please try again.",
    );
  return body;
}

function FileModelSelector({
  file,
  models,
  availability,
  onChanged,
}: {
  file: StoredFile;
  models: CatalogModel[];
  availability: Record<string, boolean>;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDetailsElement>(null);
  const savedClose = useRef(false);
  const savedValue = file.file_model
    ? JSON.stringify([file.file_model.provider, file.file_model.model])
    : "";
  const [value, setValue] = useState(savedValue);
  const [thresholdEnabled, setThresholdEnabled] = useState(
    file.file_model?.thresholdPercent != null,
  );
  const [threshold, setThreshold] = useState(
    file.file_model?.thresholdPercent ?? 20,
  );
  useEffect(() => {
    setValue(savedValue);
    setThresholdEnabled(file.file_model?.thresholdPercent != null);
    setThreshold(file.file_model?.thresholdPercent ?? 20);
  }, [file.id, savedValue, file.file_model?.thresholdPercent]);
  const changed = value !== savedValue ||
    (!!value && (thresholdEnabled ? threshold : null) !== (file.file_model?.thresholdPercent ?? null));
  function resetDraft() {
    setValue(savedValue);
    setThresholdEnabled(file.file_model?.thresholdPercent != null);
    setThreshold(file.file_model?.thresholdPercent ?? 20);
    setError("");
  }
  const options = models.filter(
    (model) =>
      model.kind === "text" &&
      providers.includes(model.provider) &&
      availability[model.provider],
  );
  const chosenModel = options.find(
    (model) => JSON.stringify([model.provider, model.model]) === value,
  );
  const estimate = file.model_estimates.find(
    (item) => item.provider === chosenModel?.provider && item.model === chosenModel?.model,
  );
  const hasActiveMap =
    file.page_map?.status === "ready" && file.page_map.enabled;
  const estimatedPercent = hasActiveMap ? threshold : 100;
  const estimatedTokens =
    estimate?.inputTokens == null
      ? null
      : (estimate.inputTokens * estimatedPercent) / 100;
  const tier = chosenModel?.longContextPricing;
  const rate =
    !chosenModel || !tier || estimatedTokens === null
      ? null
      : tier.mode === "none"
        ? chosenModel.inputPrice
        : tier.threshold == null
          ? null
          : estimatedTokens > tier.threshold
            ? (tier.inputPrice ?? null)
            : chosenModel.inputPrice;
  const estimatedCost =
    estimatedTokens === null || rate === null
      ? null
      : (estimatedTokens * rate) / 1_000_000;
  async function saveSettings() {
    setBusy(true);
    setError("");
    try {
      const [provider, model] = value ? JSON.parse(value) : [null, null];
      await request(`/api/context/${file.id}/model`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, thresholdPercent: thresholdEnabled ? threshold : null }),
      });
      await onChanged();
      if (panel.current?.open) {
        savedClose.current = true;
        panel.current.open = false;
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save the file model.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-5">
      <details ref={panel} className="context-disclosure" onToggle={(event) => {
        if (!event.currentTarget.open) {
          if (savedClose.current) savedClose.current = false;
          else resetDraft();
        }
      }}>
        <summary className="font-semibold cursor-pointer flex flex-wrap items-center gap-x-3 gap-y-1" onClick={(event) => {
          if (busy) { event.preventDefault(); return; }
          if (panel.current?.open && changed) {
            event.preventDefault();
            if (window.confirm("Save your changes before closing? Select Cancel to discard them.")) void saveSettings();
            else { resetDraft(); panel.current.open = false; }
          }
        }}>
          <span className="inline-flex items-center gap-2">
            <FiSliders aria-hidden="true" className="text-lg" />
            Override model
          </span>
          {file.file_model && (
            <span className="console-muted text-sm">
              {labels[file.file_model.provider]} · {file.file_model.model}
              {file.file_model.thresholdPercent !== null &&
                ` · ${file.file_model.thresholdPercent}% threshold`}
            </span>
          )}
        </summary>
        <div className="context-disclosure-content">
          <p className="console-muted text-sm mt-1">
            The override model is used instead of the execution model when this
            file appears in a request. The idea is to help you reduce token
            usage and cost for large files.{" "}
            {!hasActiveMap
              ? "Creating a map gives you more control on when the override model is used"
              : ""}
          </p>
          <FileModelDropdown
            file={file}
            options={options}
            value={value}
            disabled={busy}
            onChange={setValue}
          />
          <p className="console-muted text-sm mt-1">
            Models are ordered by estimated full-file input cost. Badge colors
            compare that cost across the available models; gray means the
            estimate is unavailable.
          </p>
          {value && (
            <div className="mt-3">
              {hasActiveMap ? (
                <>
                  <label className="flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      className="console-checkbox"
                      checked={thresholdEnabled}
                      disabled={busy}
                      onChange={(event) => setThresholdEnabled(event.target.checked)}
                    />
                    Enable threshold for override model
                  </label>
                  <p className="console-muted text-sm mt-1">
                    A file map means that only a percentage of your file is used
                    in the request. You can configure a threshold percentage
                    beyond which the override model should be used.
                  </p>
                  {thresholdEnabled && (
                    <>
                      <label
                        htmlFor={`file-model-threshold-${file.id}`}
                        className="font-semibold block mt-2"
                      >
                        Override at {threshold}% of pages or more —{" "}
                        <span aria-live="polite">
                          estimated file input:{" "}
                          {estimatedCost !== null
                            ? `$${estimatedCost.toFixed(6)}`
                            : "unavailable"}
                        </span>
                      </label>
                      <input
                        id={`file-model-threshold-${file.id}`}
                        className="range range-warning w-full mt-2"
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={threshold}
                        disabled={busy}
                        onChange={(event) =>
                          setThreshold(Number(event.target.value))
                        }
                      />
                      <p className="console-muted text-sm">
                        The estimate assumes tokens are evenly distributed
                        across pages and excludes other request costs.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <></>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn btn-sm console-primary" disabled={busy || !changed} onClick={() => void saveSettings()}>
              {busy ? "Saving…" : "Save settings"}
            </button>
            <button type="button" className="btn btn-sm console-secondary" disabled={busy} onClick={() => { resetDraft(); if (panel.current) panel.current.open = false; }}>
              Cancel
            </button>
          </div>
          {/*<p className="console-muted text-sm mt-1">
            When multiple files trigger overrides, the first applicable file in
            the request chooses the model. Choose a model that supports the
            endpoint's required capabilities.
          </p>*/}
          {error && (
            <p role="alert" className="console-error mt-2">
              {error}
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

export default function ContextManager({
  onFilesChanged,
}: {
  onFilesChanged?: (files: StoredFile[]) => void;
}) {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [mapFileId, setMapFileId] = useState<string | null>(null);
  const previousMapStatuses = useRef<Record<string, string>>({});
  const [completedMaps, setCompletedMaps] = useState<Record<string, string>>({});
  const [showAutoMapSettings, setShowAutoMapSettings] = useState(false);
  const autoMapHeading = useRef<HTMLHeadingElement>(null);
  const autoMapButton = useRef<HTMLButtonElement>(null);
  const [autoMapEnabled, setAutoMapEnabled] = useState(false);
  const [autoMapModel, setAutoMapModel] = useState("");
  const [autoMapOverride, setAutoMapOverride] = useState(false);
  const [autoMapDetailed, setAutoMapDetailed] = useState(false);
  const [autoMapThresholdEnabled, setAutoMapThresholdEnabled] = useState(true);
  const [autoMapThreshold, setAutoMapThreshold] = useState(20);
  const [autoMapSaved, setAutoMapSaved] = useState("null");
  const [autoMapBusy, setAutoMapBusy] = useState(false);
  const [autoMapMessage, setAutoMapMessage] = useState("");

  useEffect(() => {
    const completed: Record<string, string> = {};
    for (const file of files) {
      const status = file.page_map?.status;
      if (status === "ready" && previousMapStatuses.current[file.id] === "computing") {
        completed[file.id] = file.page_map!.updated_at;
      }
    }
    previousMapStatuses.current = Object.fromEntries(files.map(file => [file.id, file.page_map?.status ?? ""]));
    if (Object.keys(completed).length) setCompletedMaps(current => ({...current, ...completed}));
  }, [files]);

  async function load() {
    const [data, catalog] = await Promise.all([
      request("/api/context", { cache: "no-store" }),
      request("/api/models", { cache: "no-store" }),
    ]);
    setModels(catalog);
    setFiles(data.files);
    setAvailability(data.availability);
    onFilesChanged?.(data.files);
  }
  useEffect(() => {
    let active = true;
    Promise.all([
      request("/api/context", { cache: "no-store" }),
      request("/api/models", { cache: "no-store" }),
      request("/api/context/settings", { cache: "no-store" }),
    ])
      .then(([data, catalog, setting]) => {
        if (active) {
          const selected = setting.autoMap;
          const value = selected ? JSON.stringify([selected.provider, selected.model]) : "";
          const override = selected?.useOverride === true;
          const detailed = selected?.detailed === true;
          const threshold = selected?.thresholdPercent ?? null;
          setAutoMapEnabled(!!selected); setAutoMapModel(value); setAutoMapOverride(override); setAutoMapDetailed(detailed);
          setAutoMapThresholdEnabled(selected ? threshold !== null : true); setAutoMapThreshold(threshold ?? 20);
          setAutoMapSaved(JSON.stringify(selected ? {model:value, useOverride:override, thresholdPercent:threshold, detailed} : null));
        }
        if (active) setModels(catalog);
        if (active) {
          setFiles(data.files);
          setAvailability(data.availability);
        }
      })
      .catch(() => {
        if (active) setError("Could not load context files.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const isComputing = files.some(
    (file) =>
      file.page_map?.status === "computing" ||
      file.model_estimates?.some((item) => item.computing),
  );
  useEffect(() => {
    if (!isComputing) return;
    let active = true;
    const timer = setInterval(() => {
      request("/api/context", { cache: "no-store" })
        .then((data) => {
          if (active) {
            setFiles(data.files);
            setAvailability(data.availability);
            onFilesChanged?.(data.files);
          }
        })
        .catch(() => {});
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isComputing, onFilesChanged]);

  const autoMapDraft = JSON.stringify(autoMapEnabled ? {model:autoMapModel, useOverride:autoMapOverride, thresholdPercent:autoMapOverride && autoMapThresholdEnabled ? autoMapThreshold : null, detailed:autoMapDetailed} : null);
  const [autoProvider, autoModel] = autoMapModel ? JSON.parse(autoMapModel) as [string, string] : ["", ""];
  const savedAutoMap = JSON.parse(autoMapSaved) as {model:string;useOverride:boolean;thresholdPercent:number|null;detailed:boolean}|null;
  const [savedProvider, savedModel] = savedAutoMap ? JSON.parse(savedAutoMap.model) as [Provider, string] : [null, null];
  useEffect(() => {
    if (showAutoMapSettings) autoMapHeading.current?.focus();
  }, [showAutoMapSettings]);
  function closeAutoMapSettings() {
    if (autoMapDraft !== autoMapSaved && !window.confirm("Discard unsaved file map settings?")) return;
    const saved = savedAutoMap;
    setAutoMapEnabled(!!saved); setAutoMapModel(saved?.model ?? ""); setAutoMapOverride(saved?.useOverride ?? false); setAutoMapDetailed(saved?.detailed ?? false);
    setAutoMapThresholdEnabled(saved ? saved.thresholdPercent !== null : true); setAutoMapThreshold(saved?.thresholdPercent ?? 20);
    setAutoMapMessage(""); setShowAutoMapSettings(false);
    requestAnimationFrame(() => autoMapButton.current?.focus());
  }
  async function saveAutoMap() {
    setAutoMapBusy(true); setAutoMapMessage("");
    try {
      const [provider, model] = autoMapModel ? JSON.parse(autoMapModel) : [null, null];
      await request("/api/context/settings", {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify({autoMap: autoMapEnabled ? {provider, model, useOverride:autoMapOverride, thresholdPercent:autoMapOverride && autoMapThresholdEnabled ? autoMapThreshold : null, detailed:autoMapDetailed} : null})});
      setAutoMapSaved(autoMapDraft); setAutoMapMessage("Settings saved.");
      setShowAutoMapSettings(false);
      requestAnimationFrame(() => autoMapButton.current?.focus());
    } catch (cause) {setAutoMapMessage(cause instanceof Error ? cause.message : "Could not save settings.");}
    finally {setAutoMapBusy(false);}
  }

  async function sync(id: string, skipProvider?: string) {
    const failures: string[] = [];
    for (const provider of providers) {
      if (!availability[provider] || provider === skipProvider) continue;
      setProgress(`Uploading to ${labels[provider]}…`);
      try {
        await request(`/api/context/${id}/providers/${provider}`, {
          method: "POST",
        });
      } catch (cause) {
        failures.push(
          `${labels[provider]}: ${cause instanceof Error ? cause.message : "Upload failed"}`,
        );
      }
    }
    return failures;
  }

  async function refreshCounts(id: string) {
    setBusy(true);
    setError("");
    try {
      await request(`/api/context/${id}/count-background`, { method: "POST" });
      await load();
      setProgress("PDF token counts are computing in the background.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not start token counting.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!selected) return;
    if (
      !selected.name.toLowerCase().endsWith(".pdf") ||
      selected.size < 5 ||
      selected.size >= 50_000_000
    ) {
      setError("Choose a PDF smaller than 50 MB.");
      return;
    }
    setBusy(true);
    setError("");
    setProgress("Preparing upload…");
    try {
      const { id } = await request("/api/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: selected.name, size: selected.size }),
      });
      const count = Math.ceil(selected.size / chunkSize);
      for (let index = 0; index < count; index++) {
        setProgress(`Uploading chunk ${index + 1} of ${count}…`);
        const chunk = selected.slice(
          index * chunkSize,
          (index + 1) * chunkSize,
        );
        await request(`/api/context/${id}/chunks?index=${index}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: chunk,
        });
      }
      const completed = await request(`/api/context/${id}/complete`, { method: "POST" });
      const failures = await sync(id, completed.autoMap?.provider);
      let countError = "";
      try {
        await request(`/api/context/${id}/count-background`, {
          method: "POST",
        });
      } catch {
        countError =
          "Could not start token counting. Use Refresh token counts to try again.";
      }
      setSelected(null);
      form.reset();
      await load();
      setProgress(
        failures.length
          ? "The PDF was saved. Some provider uploads need attention."
          : "PDF uploaded. Token counts are computing in the background.",
      );
      if (failures.length || countError || completed.mapWarning)
        setError([...failures, countError, completed.mapWarning].filter(Boolean).join(" "));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not upload the PDF.",
      );
      setProgress("");
      try {
        await load();
      } catch {
        /* Keep the upload error visible. */
      }
    } finally {
      setBusy(false);
    }
  }

  async function syncFile(id: string, provider: Provider) {
    setBusy(true);
    setError("");
    setProgress(`Uploading to ${labels[provider]}…`);
    try {
      await request(`/api/context/${id}/providers/${provider}`, {
        method: "POST",
      });
      await load();
      setProgress(`${labels[provider]} file uploaded.`);
    } catch (cause) {
      setError(
        `${labels[provider]}: ${cause instanceof Error ? cause.message : "Upload failed."}`,
      );
      setProgress("");
      try {
        await load();
      } catch {
        /* Keep the upload error visible. */
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeFile(file: StoredFile) {
    if (
      !window.confirm(
        file.status === "ready"
          ? `Delete ${file.filename} from your database and its uploaded provider accounts?`
          : "Remove this incomplete upload and its saved chunks?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await request(`/api/context/${file.id}`, { method: "DELETE" });
      await load();
      setProgress("File deleted.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not remove the upload.",
      );
      try {
        await load();
      } catch {
        /* Keep the deletion error visible. */
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="context-manager-view mb-6" hidden={showAutoMapSettings}>
        <h2 className="text-2xl font-bold">Manage context files</h2>
        <p className="console-muted mt-2">
          Upload PDFs and keep a copy ready for your model providers.
        </p>
      </div>
      <section className="context-manager-view card console-card border mb-6" hidden={!showAutoMapSettings}>
        <div className="card-body">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 ref={autoMapHeading} tabIndex={-1} className="card-title">Default file map settings</h2>
            <button type="button" className="btn btn-sm btn-outline" disabled={autoMapBusy} onClick={closeAutoMapSettings}>Close</button>
          </div>
          <p className="console-muted text-sm">Choose a model to automatically create a file map for each newly uploaded PDF. Mapping sends the file to the selected provider and incurs model charges. Maps are enabled for inference when ready. <a className="underline" href="https://usemyllm.dev/how-it-works#file-maps" target="_blank" rel="noopener noreferrer">Learn more about file maps</a></p>
          <label className="flex items-center gap-3 mt-2"><input type="checkbox" className="console-checkbox" checked={autoMapEnabled} disabled={loading || autoMapBusy} onChange={event => {setAutoMapEnabled(event.target.checked); setAutoMapMessage("");}} /> Automatically create file maps</label>
          {autoMapEnabled && <div className="grid gap-3 mt-2">
            <ModelSelect label="Mapping model" models={models.filter(m => providers.includes(m.provider))} availability={availability} provider={autoProvider} model={autoModel} disabled={loading || autoMapBusy} onChange={entry => {setAutoMapModel(JSON.stringify([entry.provider, entry.model])); setAutoMapMessage("");}} />
            <label className="flex items-start gap-3"><input type="checkbox" className="console-checkbox mt-1" checked={autoMapDetailed} disabled={autoMapBusy} onChange={event => {setAutoMapDetailed(event.target.checked); setAutoMapMessage("");}} /><span>Detailed map<span className="block console-muted text-sm">Review each domain for subtopics and off-topic information. This takes longer and incurs additional model charges.</span></span></label>
            <label className="flex items-center gap-3"><input type="checkbox" className="console-checkbox" checked={autoMapOverride} disabled={autoMapBusy} onChange={event => {setAutoMapOverride(event.target.checked); setAutoMapMessage("");}} /> Use this model as the file override</label>
            {autoMapOverride && <div>
              <p className="console-muted text-sm">For each new file, use this model in place of the endpoint model. Until a map is ready, requests use the whole file, which counts as 100% of pages.</p>
              <label className="flex items-center gap-3 mt-2"><input type="checkbox" className="console-checkbox" checked={autoMapThresholdEnabled} disabled={autoMapBusy} onChange={event => {setAutoMapThresholdEnabled(event.target.checked); setAutoMapMessage("");}} /> Enable threshold for override model</label>
              {autoMapThresholdEnabled && <><label htmlFor="auto-map-threshold" className="font-semibold block mt-2">Override at {autoMapThreshold}% of pages or more</label><input id="auto-map-threshold" className="range range-warning w-full mt-2" type="range" min="0" max="100" step="1" value={autoMapThreshold} disabled={autoMapBusy} onChange={event => {setAutoMapThreshold(Number(event.target.value)); setAutoMapMessage("");}} /></>}
            </div>}
          </div>}
          <div><button type="button" className="btn btn-sm console-primary mt-2" disabled={loading || autoMapBusy || autoMapDraft === autoMapSaved || (autoMapEnabled && !autoMapModel)} onClick={() => void saveAutoMap()}>{autoMapBusy ? "Saving…" : "Save settings"}</button> {autoMapMessage && <span role="status" className="text-sm">{autoMapMessage}</span>}</div>
        </div>
      </section>
      <section className="context-manager-view card console-card border mb-6" hidden={showAutoMapSettings}>
        <div className="card-body">
          <h2 className="card-title">
            <FiUpload aria-hidden="true" /> Upload a PDF
          </h2>
          <p className="console-muted">
            PDFs smaller than 50 MB are stored in your database and uploaded to
            every configured OpenAI, Anthropic and Gemini account. Provider
            storage and usage terms apply. Shared files can be used by
            applications connected to an endpoint with file access.
          </p>
          <form onSubmit={upload} className="context-upload-form mt-4">
            <label
              className={`context-file-picker${busy ? " is-disabled" : ""}`}
              htmlFor="context-pdf"
            >
              <input
                id="context-pdf"
                className="context-file-input"
                type="file"
                accept=".pdf,application/pdf"
                required
                disabled={busy}
                aria-describedby="context-file-hint"
                onChange={(event) =>
                  setSelected(event.target.files?.[0] ?? null)
                }
              />
              <span className="context-file-icon">
                <FiFileText aria-hidden="true" />
              </span>
              <span className="context-file-details">
                <strong>{selected ? selected.name : "Choose a PDF"}</strong>
                <span id="context-file-hint">
                  {selected
                    ? `${(selected.size / 1024 / 1024).toFixed(2)} MB selected`
                    : "PDF files smaller than 50 MB"}
                </span>
              </span>
              <span className="context-file-action" aria-hidden="true">
                {selected ? "Change file" : "Browse files"}
              </span>
            </label>
            <div className="console-surface rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <strong>Default file map</strong>
                <button ref={autoMapButton} type="button" className="btn btn-sm btn-outline" disabled={busy || loading} onClick={() => {setAutoMapMessage(""); setShowAutoMapSettings(true);}}><FiSliders aria-hidden="true" /> {savedAutoMap ? "Edit" : "Configure"}</button>
              </div>
              {loading ? <p className="console-muted text-sm mt-2">Loading settings…</p> : savedAutoMap && savedProvider ? <div className="console-muted text-sm mt-2">
                <p>Mapping model: {labels[savedProvider] ?? savedProvider} · {savedModel}</p>
                <p>Detailed map: {savedAutoMap.detailed ? "On" : "Off"}</p>
                <p>File override: {savedAutoMap.useOverride ? savedAutoMap.thresholdPercent === null ? "Enabled for all requests" : `Enabled at ${savedAutoMap.thresholdPercent}% of pages or more` : "Off"}</p>
                {!availability[savedProvider] && <p className="console-error">This model provider is currently unavailable.</p>}
              </div> : <p className="console-muted text-sm mt-2">Automatic file mapping is off.</p>}
              <p className="text-sm mt-2"><a className="underline" href="https://usemyllm.dev/how-it-works#file-maps" target="_blank" rel="noopener noreferrer">Learn more about file maps</a></p>
              {autoMapMessage && <p role="status" className="text-sm mt-2">{autoMapMessage}</p>}
            </div>
            <button
              className="btn console-primary context-upload-button"
              disabled={busy || !selected}
            >
              Upload PDF
            </button>
          </form>
          {progress && (
            <p role="status" className="console-muted mt-3">
              {progress}
            </p>
          )}
          {error && (
            <p role="alert" className="console-error mt-3">
              {error}
            </p>
          )}
        </div>
      </section>
      <section className="context-manager-view card console-card border" hidden={showAutoMapSettings}>
        <div className="card-body">
          <h2 className="card-title">
            <FiFileText aria-hidden="true" /> Context files
          </h2>
          {loading ? (
            <p>Loading files…</p>
          ) : !files.length ? (
            <p className="console-muted">No PDFs uploaded yet.</p>
          ) : (
            <div className="grid gap-4 mt-4">
              {files.map((file) => (
                <article
                  className="console-surface rounded-xl p-4"
                  key={file.id}
                >
                  <h3 className="font-bold">{file.filename}</h3>
                  <p className="console-muted">
                    {(file.size_bytes / 1024 / 1024).toFixed(2)} MB ·{" "}
                    {file.page_count == null
                      ? "Page count unavailable"
                      : `${file.page_count.toLocaleString()} pages`}{" "}
                    ·{" "}
                    {file.status === "ready"
                      ? "Saved in database"
                      : "Incomplete upload"}
                  </p>
                  {file.status === "ready" && (
                    <ul
                      className="context-provider-files mt-3"
                      aria-label={`Provider file availability for ${file.filename}`}
                    >
                      {providers.map((provider) => {
                        const item = file.providers.find(
                          (entry) => entry.provider === provider,
                        );
                        const expired = Boolean(
                          item?.expiresAt &&
                          new Date(item.expiresAt).getTime() <= Date.now(),
                        );
                        const needsUpload = Boolean(
                          availability[provider] && (!item?.fileId || expired),
                        );
                        const state = !availability[provider]
                          ? "unavailable"
                          : expired
                            ? "expired"
                            : item?.fileId
                              ? "available"
                              : "unavailable";
                        const status = !availability[provider]
                          ? "Not configured"
                          : expired
                            ? "Expired"
                            : item?.fileId
                              ? "Available"
                              : "Not uploaded";
                        const tooltipId = `context-file-id-${file.id}-${provider}`;
                        return (
                          <li key={provider} className="context-provider-file">
                            <span
                              className={`context-provider-dot is-${state}`}
                              aria-hidden="true"
                            />
                            <span className="context-provider-name-wrap">
                              <strong
                                tabIndex={item?.fileId ? 0 : undefined}
                                aria-describedby={
                                  item?.fileId ? tooltipId : undefined
                                }
                              >
                                {labels[provider]}
                              </strong>
                              {item?.fileId && (
                                <span
                                  id={tooltipId}
                                  className="context-provider-file-tooltip"
                                  role="tooltip"
                                >
                                  File ID: {item.fileId}
                                </span>
                              )}
                            </span>
                            <span className="console-muted text-sm">
                              {status}
                            </span>
                            {needsUpload && (
                              <button
                                type="button"
                                className="context-provider-upload"
                                disabled={busy}
                                onClick={() => void syncFile(file.id, provider)}
                                aria-label={`${expired ? "Re-upload" : "Upload"} ${file.filename} to ${labels[provider]}`}
                              >
                                {expired ? "Upload again" : "Upload"}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {file.status === "ready" && (mapFileId === file.id ? (
                    <section className="mt-5" aria-labelledby={`context-map-heading-${file.id}`}>
                      <h4 id={`context-map-heading-${file.id}`} className="font-bold text-lg">
                        {file.page_map?.status === "ready" ? "Modify file map" : "Create a file map"}
                      </h4>
                      <ContextMapPanel fileId={file.id} filename={file.filename} models={models} estimates={file.model_estimates} map={file.page_map} onChanged={load} open onClose={() => setMapFileId(null)}/>
                    </section>
                  ) : (
                    <>
                      {(file.page_map?.status === "ready" || (file.page_map?.status === "computing" && file.page_map.phase === "review")) ? (
                        <ContextFileMap
                          fileId={file.id}
                          map={file.page_map}
                          onChanged={load}
                          preview={file.page_map.status === "computing"}
                          openOnCompletion={completedMaps[file.id]}
                        />
                      ) : (
                        <section
                          className="mt-5"
                          aria-labelledby={`context-map-heading-${file.id}`}
                        >
                          <h4
                            id={`context-map-heading-${file.id}`}
                            className="font-bold text-lg"
                          >
                            Create a file map
                          </h4>
                          <p className="console-muted text-sm mt-1">
                            Large files increase token usage and can make AI
                            requests more expensive. A file map can help select
                            relevant pages instead of sending the entire file.
                          </p>
                          <details className="context-disclosure mt-3">
                            <summary className="font-semibold cursor-pointer">
                              <span className="inline-flex items-center gap-2">
                                <RiMoneyDollarCircleLine
                                  aria-hidden="true"
                                  className="text-lg"
                                />
                                Cost of using this file without a map
                              </span>{" "}
                              {file.model_estimates.some(
                                (item) => item.computing,
                              ) && (
                                <span
                                  className="console-muted text-sm"
                                  role="status"
                                >
                                  · Computing…
                                </span>
                              )}
                            </summary>
                            <div className="context-disclosure-content">
                              <p className="console-muted text-sm">
                                These are cost estimates for a single LLM
                                invocation if this entire file is used as input.
                                Token counts can vary across providers and
                                models
                              </p>
                              {file.model_estimates.length ? (
                                <div className="overflow-x-auto">
                                  <table className="table">
                                    <thead>
                                      <tr>
                                        <th>Model</th>
                                        <th>Input tokens</th>
                                        <th>Estimated file input</th>
                                        <th>Context tier</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {file.model_estimates.map((item) => (
                                        <tr key={item.provider + item.model}>
                                          <td>
                                            {labels[item.provider]} ·{" "}
                                            {item.model}
                                          </td>
                                          <td>
                                            {item.computing ? (
                                              "Computing…"
                                            ) : item.inputTokens == null ? (
                                              (item.error ?? "Not counted")
                                            ) : (
                                              <>
                                                {item.inputTokens.toLocaleString()}
                                                {item.countModel && (
                                                  <span className="console-muted block text-xs">
                                                    Counted with{" "}
                                                    {item.countModel}
                                                  </span>
                                                )}
                                              </>
                                            )}
                                          </td>
                                          <td>
                                            {item.computing
                                              ? "Computing…"
                                              : item.estimatedCost == null
                                                ? "Unavailable"
                                                : `$${item.estimatedCost.toFixed(8)}`}
                                          </td>
                                          <td>
                                            {item.computing
                                              ? "Computing…"
                                              : item.context}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <p className="console-muted mt-2">
                                  Add a text model to estimate its PDF input
                                  cost.
                                </p>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm mt-3"
                                disabled={
                                  busy ||
                                  file.model_estimates.some(
                                    (item) => item.computing,
                                  )
                                }
                                onClick={() => void refreshCounts(file.id)}
                              >
                                Refresh token counts
                              </button>
                            </div>
                          </details>
                        </section>
                      )}
                      <FileModelSelector
                        file={file}
                        models={models}
                        availability={availability}
                        onChanged={load}
                      />
                      <div className="context-file-actions flex flex-wrap gap-2 mt-4">
                        <button
                          type="button"
                          className="btn console-primary"
                          onClick={() => setMapFileId(file.id)}
                        >
                          {file.page_map?.status === "ready"
                            ? "Modify Map"
                            : "Create a map"}
                        </button>
                        <Link
                          className="btn context-talk-button"
                          href={`/context/${encodeURIComponent(file.id)}/talk`}
                        >
                          Talk to PDF
                        </Link>
                        <button
                          type="button"
                          className="btn console-secondary"
                          disabled={busy}
                          onClick={() => void removeFile(file)}
                        >
                          Delete file
                        </button>
                      </div>
                      {file.page_map?.status === "failed" && <p role="alert" className="console-error text-sm mt-2">File map needs attention: {file.page_map.error || "Map generation did not finish. Open Modify Map to retry."}</p>}
                      {file.page_map?.status === "computing" && <ContextMapProgress phase={file.page_map.phase} detailed={file.page_map.detailed} completedPages={file.page_map.completed_pages} totalPages={file.page_map.page_count} reviewedDomains={file.page_map.reviewed_domains} totalDomains={file.page_map.total_domains} currentDomain={file.page_map.current_domain} />}
                    </>
                  ))}
                  {file.status !== "ready" && (
                    <button
                      type="button"
                      className="btn mt-3"
                      disabled={busy}
                      onClick={() => void removeFile(file)}
                    >
                      Remove incomplete upload
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
