"use client";

import { useEffect, useState } from "react";
import { FiFileText, FiUpload } from "react-icons/fi";
import { RiMoneyDollarCircleLine } from "react-icons/ri";
import ContextMapPanel from "./ContextMapPanel";
import ContextFileMap from "./ContextFileMap";
import ContextTalkPanel from "./ContextTalkPanel";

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
  completed_pages: number;
  input_tokens: number | string | null;
  error: string | null;
  pages: { page: number; summary: string; topics: string[] }[];
};
type StoredFile = {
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

export default function ContextManager({
  onFilesChanged,
}: {
  onFilesChanged?: (files: StoredFile[]) => void;
}) {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [openPanels, setOpenPanels] = useState<
    Record<string, "map" | "talk" | undefined>
  >({});
  function togglePanel(id: string, panel: "map" | "talk") {
    setOpenPanels((current) => ({
      ...current,
      [id]: current[id] === panel ? undefined : panel,
    }));
  }
  function closePanel(id: string) {
    setOpenPanels((current) => ({ ...current, [id]: undefined }));
  }

  async function load() {
    const data = await request("/api/context", { cache: "no-store" });
    setFiles(data.files);
    setAvailability(data.availability);
    onFilesChanged?.(data.files);
  }
  useEffect(() => {
    let active = true;
    request("/api/context", { cache: "no-store" })
      .then((data) => {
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

  async function sync(id: string) {
    const failures: string[] = [];
    for (const provider of providers) {
      if (!availability[provider]) continue;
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
      await request(`/api/context/${id}/complete`, { method: "POST" });
      const failures = await sync(id);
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
      if (failures.length || countError)
        setError([...failures, countError].filter(Boolean).join(" "));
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
      <div className="mb-6">
        <h2 className="text-2xl font-bold">Manage context files</h2>
        <p className="console-muted mt-2">
          Upload PDFs and keep a copy ready for your model providers.
        </p>
      </div>
      <section className="card console-card border mb-6">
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
      <section className="card console-card border">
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
                  {file.status === "ready" && (
                    <>
                      {file.page_map?.status === "ready" ? (
                        <ContextFileMap fileId={file.id} map={file.page_map} onChanged={load} />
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
                      <div className="context-file-actions flex flex-wrap gap-2 mt-4">
                        <button
                          type="button"
                          className="btn console-primary"
                          aria-expanded={openPanels[file.id] === "map"}
                          aria-controls={`context-map-panel-${file.id}`}
                          onClick={() => togglePanel(file.id, "map")}
                        >
                          {file.page_map?.status === "ready"
                            ? "Modify Map"
                            : "Create a map"}
                        </button>
                        <button
                          type="button"
                          className="btn context-talk-button"
                          aria-expanded={openPanels[file.id] === "talk"}
                          aria-controls={`context-talk-panel-${file.id}`}
                          onClick={() => togglePanel(file.id, "talk")}
                        >
                          Talk to PDF
                        </button>
                        <button
                          type="button"
                          className="btn console-secondary"
                          disabled={busy}
                          onClick={() => void removeFile(file)}
                        >
                          Delete file
                        </button>
                      </div>
                      {file.page_map?.status === "computing" && (
                        <p role="status" className="console-muted text-sm mt-2">
                          File map: computing {file.page_map.completed_pages}/
                          {file.page_map.page_count} pages…
                        </p>
                      )}
                      <ContextMapPanel
                        fileId={file.id}
                        estimates={file.model_estimates}
                        map={file.page_map}
                        onChanged={load}
                        open={openPanels[file.id] === "map"}
                        onClose={() => closePanel(file.id)}
                      />
                      <ContextTalkPanel
                        fileId={file.id}
                        models={file.model_estimates}
                        mapReady={file.page_map?.status === "ready"}
                        pageCount={
                          file.page_count ?? file.page_map?.page_count ?? null
                        }
                        open={openPanels[file.id] === "talk"}
                        onClose={() => closePanel(file.id)}
                      />
                    </>
                  )}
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
