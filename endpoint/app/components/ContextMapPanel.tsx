"use client";
import { useEffect, useState } from "react";
type Estimate = {
  provider: string;
  model: string;
  estimatedCost: number | null;
  inputTokens: number | null;
  countModel: string | null;
};
type MapData = {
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
  updated_at: string;
  error: string | null;
  pages: { page: number; summary: string; topics: string[] }[];
};
const names: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Gemini",
};
export default function ContextMapPanel({
  fileId,
  estimates,
  map,
  onChanged,
  open,
  onClose,
}: {
  fileId: string;
  estimates: Estimate[];
  map: MapData | null;
  onChanged: () => Promise<void>;
  open: boolean;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [started, setStarted] = useState<{previousUpdate:string|null}|null>(null);
  useEffect(() => {
    if (started && map?.status === "ready" && map.updated_at !== started.previousUpdate) onClose();
  }, [started, map?.status, map?.updated_at, onClose]);
  const chosen = estimates.find(
    (e) => JSON.stringify([e.provider, e.model]) === selected,
  );
  async function start() {
    if (!chosen) return;
    if (
      map &&
      (map.status === "ready" ||
        (map.status === "failed" &&
          (map.map_type !== "domain_v2" ||
            map.provider !== chosen.provider ||
            map.model !== chosen.model))) &&
      !window.confirm(
        "Create a new map? This will replace the current map and any saved progress.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/context/${fileId}/map`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: chosen.provider,
          model: chosen.model,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not start mapping.");
      setStarted({previousUpdate:map?.updated_at ?? null});
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start mapping.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id={`context-map-panel-${fileId}`}
      hidden={!open}
      className="context-file-panel mt-4"
      aria-labelledby={`context-map-panel-title-${fileId}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h5 id={`context-map-panel-title-${fileId}`} className="font-bold">
          {map?.status === "ready" ? "Modify Map" : "File map"}{" "}
          {map?.map_type === "page" && (
            <span className="console-muted text-sm">(legacy page map)</span>
          )}{" "}
          {map?.status === "computing" && (
            <span role="status" className="console-muted text-sm">
              · Computing {map.completed_pages}/{map.page_count}…
            </span>
          )}
        </h5>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close file map"
        >
          Close
        </button>
      </div>
      <p className="console-muted text-sm mt-2">
        Create a file map to reduce your token cost for this file. The prices
        indicate the rough cost of creating the map for a given model
      </p>
      <label className="block mt-3">
        {/*Model and estimated PDF input cost*/}
        <select
          className="select select-bordered w-full mt-1"
          value={selected}
          disabled={busy || map?.status === "computing"}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Choose a model</option>
          {estimates.map((e) => (
            <option
              key={JSON.stringify([e.provider, e.model])}
              value={JSON.stringify([e.provider, e.model])}
            >
              {names[e.provider] ?? e.provider} · {e.model} —{" "}
              {e.estimatedCost == null
                ? "estimate unavailable"
                : `about $${e.estimatedCost.toFixed(6)} input`}
            </option>
          ))}
        </select>
      </label>
      {chosen?.countModel && (
        <p className="console-muted text-sm mt-1">
          PDF input count was measured using {chosen.countModel}; actual usage
          can differ.
        </p>
      )}
      <button
        type="button"
        className="btn btn-sm console-primary mt-3"
        disabled={!chosen || busy || map?.status === "computing"}
        onClick={() => void start()}
      >
        {busy
          ? "Starting…"
          : map?.status === "failed"
            ? "Resume or replace map"
            : map
              ? "Create a new map"
              : "Create file map"}
      </button>
      {error && (
        <p className="console-error mt-2" role="alert">
          {error}
        </p>
      )}
      {map && (
        <div className="mt-3">
          <p>
            Status:{" "}
            {map.status === "computing"
              ? "Computing"
              : map.status === "ready"
                ? "Ready"
                : "Needs attention"}{" "}
            · {map.completed_pages}/{map.page_count} pages ·{" "}
            {names[map.provider] ?? map.provider} / {map.model}
          </p>
          {map.error && <p className="console-error">{map.error}</p>}
          {map.map_type === "domain" && (
            <p className="console-muted text-sm">
              This older domain map does not have topic page ranges. Create a
              new map to select individual topics.
            </p>
          )}
          {map.status === "ready" && (
            <p className="console-muted">
              Map input tokens ({map.model}):{" "}
              {map.input_tokens == null
                ? "Unavailable"
                : Number(map.input_tokens).toLocaleString()}
            </p>
          )}
          {/*<details className="context-disclosure mt-2">
            <summary className="cursor-pointer">
              {map.status === "ready" ? "View JSON map" : "View saved JSON map"}
            </summary>
            {map.status !== "ready" && (
              <p className="console-muted text-sm mt-1">
                {(
                  map.map_type !== "page"
                    ? map.domains.length
                    : map.pages.length
                )
                  ? `Partial map: ${map.completed_pages} of ${map.page_count} pages saved.`
                  : "No pages have been saved yet."}
              </p>
            )}
            <pre className="console-surface rounded-xl p-3 text-sm">
              {JSON.stringify(
                map.map_type !== "page"
                  ? { domains: map.domains }
                  : { pages: map.pages },
                null,
                2,
              )}
            </pre>
          </details>*/}
        </div>
      )}
    </section>
  );
}
