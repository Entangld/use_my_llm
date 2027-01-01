"use client";
import { useEffect, useState } from "react";
import { LuText, LuImage } from "react-icons/lu";
import type { FileMapUsage } from "../../lib/file-map-usage";
import { requestDetails } from "../../lib/activity-request";
type Usage = {
  request_kind: "text" | "image" | null;
  file_map_usage: FileMapUsage[] | null;
  price_snapshot: {
    longContextPricing?: { mode: string; threshold?: number } | null;
  } | null;
  id: string;
  log_id: string | null;
  operation: string;
  provider: string;
  model: string;
  created_at: string;
  status: "pending" | "reported" | "unavailable";
  input_tokens: number | string | null;
  output_tokens: number | string | null;
  reasoning_tokens: number | string | null;
  cache_read_tokens: number | string | null;
  cache_write_5m_tokens: number | string | null;
  cache_write_1h_tokens: number | string | null;
  cache_write_30m_tokens: number | string | null;
  cache_write_12h_tokens: number | string | null;
  search_calls: number | string | null;
  search_queries: number | string | null;
  estimated_cost: number | string | null;
  estimate_complete: boolean;
  estimate_notes: string[] | null;
};
type Log = {
  request_type: "text" | "image" | null;
  id: string;
  endpoint_id: string;
  domain: string;
  verdict: string;
  reason: string;
  request: unknown;
  created_at: string;
  guard_model: string | null;
  execution_model: string | null;
  terms_version: number | null;
  guard_provider: string | null;
  execution_provider: string | null;
  request_status: string | null;
  failure_reason: string | null;
  usage: Usage[];
  missing_usage: boolean;
};
type Total = {
  period: "today" | "week" | "month";
  total: number;
  calls: number;
  priced: number;
  text_cost: number;
  image_cost: number;
  other_cost: number;
};
type ActivityData = {
  logs: Log[];
  internal: Usage[];
  totals: Total[];
  timezone: string;
  files: { id: string; filename: string }[];
  domains: string[];
};
const labels: Record<string, string> = {
  guard: "Guard",
  responses: "Text execution",
  images: "Image generation",
  model_test: "Model test",
  model_validation: "Model validation",
  context_talk: "Talk to PDF",
  context_mapping: "PDF page mapping",
  context_page_selection: "PDF page selection",
  price_lookup: "Pricing lookup",
  terms_review: "Terms review",
};
function statusColor(status: string | null): string {
  if (status === "allowed" || status === "succeeded" || status === "reported")
    return "console-success";
  if (status === "violation" || status === "failed") return "console-error";
  return "console-muted";
}
function displayRequest(request: unknown): unknown {
  if (!request || typeof request !== "object" || Array.isArray(request))
    return request;
  const { model: _model, ...rest } = request as Record<string, unknown>;
  return rest;
}
function money(value: number | string) {
  const n = Number(value);
  if (n > 0 && n < 0.00000001) return "<$0.00000001";
  return (
    "$" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    })
  );
}
function typeLabel(kind: string | null | undefined) {
  return kind === "image" ? "Image" : kind === "text" ? "Text" : "Unknown type";
}
function TypeIcon({ kind }: { kind: string | null | undefined }) {
  const label = typeLabel(kind);
  return kind === "text" || kind === "image" ? (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center align-middle text-lg"
    >
      {kind === "text" ? (
        <LuText aria-hidden="true" />
      ) : (
        <LuImage aria-hidden="true" />
      )}
    </span>
  ) : (
    <span className="text-sm">{label}</span>
  );
}
function usageType(u: Usage) {
  return (
    u.request_kind ??
    (u.operation === "images"
      ? "image"
      : ["model_test", "model_validation"].includes(u.operation)
        ? null
        : "text")
  );
}
function CostPercentages({ total }: { total: Total | undefined }) {
  const percent = (cost: number) =>
    total && total.total > 0
      ? ((100 * cost) / total.total).toFixed(1) + "%"
      : "—";
  return (
    <div className="activity-cost-split">
      <span>
        <TypeIcon kind="text" /> {percent(total?.text_cost ?? 0)}
      </span>
      <span>
        <TypeIcon kind="image" /> {percent(total?.image_cost ?? 0)}
      </span>
      {!!total?.other_cost && <span>Other {percent(total.other_cost)}</span>}
    </div>
  );
}
function costLabel(usage: Usage[], missing = false) {
  if (!usage.length) return "Not recorded";
  const known = usage.filter((u) => u.estimated_cost !== null);
  if (!known.length) return "Unavailable";
  const amount = known.reduce((sum, u) => sum + Number(u.estimated_cost), 0);
  return (
    (missing ||
    usage.some(
      (u) =>
        u.status !== "reported" ||
        !u.estimate_complete ||
        u.estimated_cost === null,
    )
      ? "Partial estimate "
      : "Estimated ") + money(amount)
  );
}
function value(n: number | string | null | undefined) {
  return n == null ? "Not reported" : Number(n).toLocaleString("en-US");
}
function mapLabel(maps: FileMapUsage[]) {
  return maps.length === 1
    ? `File map · ${Math.round((100 * maps[0].selectedPages) / maps[0].totalPages)}% of pages`
    : `File map · ${maps.length} files`;
}
function FileMapDetails({ maps }: { maps: FileMapUsage[] }) {
  return (
    <div className="text-sm">
      <strong>File map used</strong>
      {maps.map((file) => (
        <p key={file.fileId}>
          {file.filename} · {file.selectedPages.toLocaleString()} /{" "}
          {file.totalPages.toLocaleString()} pages (
          {Math.round((100 * file.selectedPages) / file.totalPages)}%)
          {file.usedWhole ? " · full file used" : ""}
        </p>
      ))}
    </div>
  );
}
function longContext(u: Usage) {
  const tier = u.price_snapshot?.longContextPricing;
  return u.status === "reported" &&
    tier?.mode === "tier" &&
    typeof tier.threshold === "number" &&
    u.input_tokens != null &&
    Number(u.input_tokens) > tier.threshold
    ? tier.threshold
    : null;
}
function UsageDetails({ usage }: { usage: Usage[] }) {
  if (!usage.length)
    return (
      <p className="console-muted">
        No model usage was recorded for this request.
      </p>
    );
  return (
    <div className="activity-usage-list">
      {usage.map((u) => (
        <section
          className="activity-usage"
          key={u.id}
          aria-label={`${labels[u.operation] ?? u.operation} usage`}
        >
          <div className="activity-usage-heading">
            <strong>
              {labels[u.operation] ?? u.operation} · {u.provider} / {u.model}
            </strong>
            <span>{costLabel([u])}</span>
          </div>
          {longContext(u) !== null && (
            <p className="console-accent font-bold text-sm">
              Long-context pricing used · more than {value(longContext(u))}{" "}
              input tokens
            </p>
          )}
          {!!u.file_map_usage?.length && (
            <FileMapDetails maps={u.file_map_usage} />
          )}
          <dl className="activity-usage-grid">
            <div>
              <dt>Input tokens</dt>
              <dd>{value(u.input_tokens)}</dd>
            </div>
            <div>
              <dt>Output tokens</dt>
              <dd>{value(u.output_tokens)}</dd>
            </div>
            <div>
              <dt>Reasoning tokens</dt>
              <dd>{value(u.reasoning_tokens)}</dd>
            </div>
            <div>
              <dt>Cached input</dt>
              <dd>{value(u.cache_read_tokens)}</dd>
            </div>
            <div>
              <dt>Web search calls</dt>
              <dd>{value(u.search_calls)}</dd>
            </div>
            <div>
              <dt>Web search queries</dt>
              <dd>{value(u.search_queries)}</dd>
            </div>
            {(
              [
                ["Cache write · 5m", u.cache_write_5m_tokens],
                ["Cache write · 1h", u.cache_write_1h_tokens],
                ["Cache write · 30m", u.cache_write_30m_tokens],
                ["Cache write · 12h", u.cache_write_12h_tokens],
              ] as const
            )
              .filter(([, n]) => n != null)
              .map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value(n)}</dd>
                </div>
              ))}
          </dl>
          {u.status === "pending" && (
            <p className="console-muted text-sm">
              Usage is pending; if the request was interrupted, the provider may
              not report its final usage.
            </p>
          )}
          {u.status === "unavailable" && (
            <p className="console-muted text-sm">
              Provider usage was not received. Charges may still apply.
            </p>
          )}
          {!!u.estimate_notes?.length && (
            <ul className="activity-usage-notes">
              {u.estimate_notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
function ActivityRow({
  log: l,
  files,
}: {
  log: Log;
  files: Map<string, string>;
}) {
  const maps = l.usage.flatMap((u) => u.file_map_usage ?? []);
  const details = requestDetails(l.request);
  return (
    <details className="activity-row">
      <summary>
        <span>{new Date(l.created_at).toLocaleString()}</span>
        <strong>{l.domain}</strong>
        <span className="console-accent">
          <TypeIcon kind={l.request_type} />
        </span>
        {l.usage.some((u) => longContext(u) !== null) && (
          <span className="console-accent text-sm font-bold">Long context</span>
        )}
        {!!maps.length && (
          <span className="console-accent text-sm font-bold">
            {mapLabel(maps)}
          </span>
        )}
        <span className="console-muted text-sm">
          {costLabel(l.usage, l.missing_usage)}
        </span>
        <span className={statusColor(l.request_status)}>
          {l.request_status ? l.request_status.toUpperCase() : "NOT RECORDED"}
        </span>
      </summary>
      <dl className="activity-details">
        <div>
          <dt>Date &amp; time</dt>
          <dd>{new Date(l.created_at).toLocaleString()}</dd>
        </div>
        <div>
          <dt>Domain</dt>
          <dd>{l.domain}</dd>
        </div>
        <div>
          <dt>Verdict</dt>
          <dd>
            <strong className={statusColor(l.verdict)}>
              {l.verdict.toUpperCase()}
            </strong>
            <p>{l.reason}</p>
          </dd>
        </div>
        <div>
          <dt>Outcome</dt>
          <dd>
            <strong className={statusColor(l.request_status)}>
              {l.request_status
                ? l.request_status.toUpperCase()
                : "NOT RECORDED"}
            </strong>
            {l.failure_reason && (
              <p className="console-error">{l.failure_reason}</p>
            )}
          </dd>
        </div>
        <div>
          <dt>Guard model</dt>
          <dd>
            {l.guard_model
              ? (l.guard_provider ? l.guard_provider + " / " : "") +
                l.guard_model
              : "Not used / not recorded"}
          </dd>
        </div>
        <div>
          <dt>Execution model</dt>
          <dd>
            {l.execution_model
              ? (l.execution_provider ? l.execution_provider + " / " : "") +
                l.execution_model +
                " (attempted)"
              : "Not used / not recorded"}
          </dd>
        </div>
        <div>
          <dt>Terms</dt>
          <dd>
            {l.terms_version != null
              ? "Version " + l.terms_version
              : "Not recorded"}
          </dd>
        </div>
        <div>
          <dt>Request cost</dt>
          <dd>{costLabel(l.usage, l.missing_usage)}</dd>
        </div>
        <div>
          <dt>Request type</dt>
          <dd>
            <TypeIcon kind={l.request_type} />
          </dd>
        </div>
        {details.prompts.length > 0 && (
          <div className="activity-request">
            <dt>Prompt</dt>
            <dd className="console-surface rounded-xl p-4 whitespace-pre-wrap break-words">
              {details.prompts.join("\n\n")}
            </dd>
          </div>
        )}
        {details.instructions && (
          <div className="activity-request">
            <dt>Instructions</dt>
            <dd className="console-surface rounded-xl p-4 whitespace-pre-wrap break-words">
              {details.instructions}
            </dd>
          </div>
        )}
        {details.files.length > 0 && (
          <div className="activity-request">
            <dt>Files</dt>
            <dd>
              <ul>
                {details.files.map((id) => (
                  <li key={id}>
                    <strong>{files.get(id) ?? "File unavailable"}</strong>{" "}
                    <span className="console-muted text-sm">{id}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        <div className="activity-request">
          <dt>Model usage and estimated cost</dt>
          <dd>
            {l.missing_usage && (
              <p className="console-muted text-sm">
                Usage is missing for one or more attempted model calls.
              </p>
            )}
            <UsageDetails usage={l.usage} />
          </dd>
        </div>
        <div className="activity-request">
          <dt>Request data</dt>
          <dd>
            <details>
              <summary>View request JSON</summary>
              <pre className="console-surface rounded-xl p-4 text-sm">
                {JSON.stringify(displayRequest(l.request), null, 2)}
              </pre>
            </details>
          </dd>
        </div>
      </dl>
    </details>
  );
}
function InternalRow({ usage: u }: { usage: Usage }) {
  return (
    <details className="activity-row">
      <summary>
        <span>{new Date(u.created_at).toLocaleString()}</span>
        <strong>Internal · {labels[u.operation] ?? u.operation}</strong>
        <span className="console-accent">
          <TypeIcon kind={usageType(u)} />
        </span>
        {longContext(u) !== null && (
          <span className="console-accent text-sm font-bold">Long context</span>
        )}
        {!!u.file_map_usage?.length && (
          <span className="console-accent text-sm font-bold">
            {mapLabel(u.file_map_usage)}
          </span>
        )}
        <span className={statusColor(u.status)}>{costLabel([u])}</span>
      </summary>
      <div className="activity-internal-details">
        <UsageDetails usage={[u]} />
      </div>
    </details>
  );
}
export default function ActivityList({ active = true, domain, onDomainChange, endpointDomains }: { active?: boolean; domain: string; onDomainChange: (domain:string) => void; endpointDomains: string[] }) {
  const internalOnly = domain === "__internal__";
  const [data, setData] = useState<ActivityData | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!active) return;
    setLoading(true);
    setError("");
    let cancelled = false;
    (async () => {
      try {
        let timezone = "UTC";
        try {
          timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        } catch {}
        const response = await fetch(
          "/api/logs?" + new URLSearchParams({ timezone, ...(internalOnly ? {scope:"internal"} : domain ? {domain} : {}) }),
        );
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!cancelled) setData(result);
      } catch {
        if (!cancelled) setError("Could not load request activity.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, domain, retry]);
  const rows = data
    ? [
        ...data.logs.map((log) => ({
          type: "request" as const,
          time: log.created_at,
          log,
        })),
        ...data.internal.map((usage) => ({
          type: "internal" as const,
          time: usage.created_at,
          usage,
        })),
      ].sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
    : [];
  const files = new Map(
    (data?.files ?? []).map((file) => [file.id, file.filename]),
  );
  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-bold">Request activity</h2>
        <p className="console-muted mt-2">
          Requests are stored in full and sent to the configured screening
          provider.
        </p>
      </div>
      {data && !loading && !error && (
        <>
          <div className="activity-totals">
            {(["today", "week", "month"] as const).map((period) => {
              const total = data.totals.find((t) => t.period === period);
              return (
                <section className="activity-total" key={period}>
                  <h3>
                    {period === "today"
                      ? "Today"
                      : period === "week"
                        ? "This week"
                        : "This month"}
                    <span className="activity-call-count">
                      {total?.calls ?? 0} model call
                      {total?.calls === 1 ? "" : "s"}
                    </span>
                  </h3>
                  <strong>{total?.priced ? money(total.total) : "—"}</strong>
                  <CostPercentages total={total} />
                </section>
              );
            })}
          </div>
          <p className="console-muted text-sm mt-2 mb-6">
            Percentages include the guard and other model calls associated with
            each request. Incomplete or unavailable usage is excluded. {internalOnly ? "Totals cover internal activity only." : domain && "Totals cover this domain; unrelated internal activity is excluded."}
          </p>
        </>
      )}
      <section className="card console-card border">
        <div className="card-body">
          <label className="grid gap-1 mb-3" htmlFor="activity-domain-filter"><span className="font-semibold">Filter by domain</span><select id="activity-domain-filter" className="select select-bordered activity-domain-filter w-full" value={domain} onChange={event => onDomainChange(event.target.value)}><option value="">All domains and internal activity</option><option value="__internal__">Internal activity only</option>{[...new Set([...endpointDomains, ...(data?.domains ?? []), ...(domain && !internalOnly ? [domain] : [])])].sort((a,b) => a.localeCompare(b)).map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          {loading ? (
            <p className="flex items-center gap-2 console-muted" role="status"><span className="loading loading-spinner loading-sm" aria-hidden="true" /> Loading activity…</p>
          ) : error ? (
            <p className="console-error" role="alert">
              {error} <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button>
            </p>
          ) : !rows.length ? (
            <p className="console-muted">{internalOnly ? "No internal activity yet." : domain ? "No requests for this domain." : "No requests yet."}</p>
          ) : (
            <div
              className="activity-list"
              aria-label="Request and internal model activity"
            >
              {rows.map((row) =>
                row.type === "request" ? (
                  <ActivityRow
                    key={"request-" + row.log.id}
                    log={row.log}
                    files={files}
                  />
                ) : (
                  <InternalRow
                    key={"internal-" + row.usage.id}
                    usage={row.usage}
                  />
                ),
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
