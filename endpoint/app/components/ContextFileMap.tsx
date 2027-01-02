"use client";
import { FiMap } from "react-icons/fi";
import { useEffect, useRef, useState } from "react";
type Topic = {
  name: string;
  start_page: number;
  end_page: number;
  reviewed?: boolean;
  review_version?: number;
  subtopics?: { start_page: number; end_page: number; description: string }[];
  off_topic?: {
    page?: number;
    start_page?: number;
    end_page?: number;
    description: string;
  }[];
  references?: {
    target_page?: number;
    start_page?: number;
    end_page?: number;
    description: string;
  }[];
};
type Domain = {
  name: string;
  start_page: number;
  end_page: number;
  topics: (Topic | string)[];
};
type Page = { page: number; summary: string; topics: string[] };
type MapData = {
  enabled: boolean;
  map_type: "page" | "domain" | "domain_v2";
  domains: Domain[];
  pages: Page[];
  page_count: number;
};
function range(start: number, end: number) {
  return start === end ? `Page ${start}` : `Pages ${start}–${end}`;
}
function pageNumbers(start: number, end: number) {
  return start === end ? `${start}` : `${start}–${end}`;
}
export default function ContextFileMap({
  fileId,
  map,
  onChanged,
  preview = false,
  openOnCompletion,
}: {
  fileId: string;
  map: MapData;
  onChanged: () => Promise<void>;
  preview?: boolean;
  openOnCompletion?: string;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (openOnCompletion && details.current) details.current.open = true;
  }, [openOnCompletion]);
  async function toggle() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/context/${fileId}/map`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !map.enabled }),
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "Could not update the file map.");
      await onChanged();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update the file map.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="context-file-map mt-5">
      <details
        ref={details}
        className="context-disclosure"
        open={preview || undefined}
      >
        <summary className="font-semibold cursor-pointer">
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <FiMap aria-hidden="true" className="text-lg" />
            <span>File map</span>
            <span className="console-muted text-sm">
              {map.map_type === "page"
                ? `${map.pages.length} pages`
                : `${map.domains.length} domains`}{" "}
              · {map.page_count} pages
            </span>
          </span>
        </summary>
        <div className="context-disclosure-content">
          <p className="console-muted text-sm mb-3">
            {preview
              ? "Generating subtopics and off-topic details for each topic."
              : "This setting controls whether Responses API requests use this file map. You can still compare both methods in Talk to PDF."}
          </p>
          {map.map_type === "page" ? (
            <ol className="context-map-list">
              {map.pages.map((page) => (
                <li key={page.page} className="context-map-entry">
                  <div className="context-map-entry-heading">
                    <strong>Page {page.page}</strong>
                  </div>
                  <p className="console-muted text-sm mt-1">{page.summary}</p>
                  {page.topics.length > 0 && (
                    <ul className="context-map-topics">
                      {page.topics.map((topic, index) => (
                        <li key={index}>{topic}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <ol className="context-map-list">
              {map.domains.map((domain) => (
                <li key={domain.start_page} className="context-map-entry">
                  <div className="context-map-entry-heading">
                    <strong>{domain.name}</strong>
                    <span className="console-muted text-sm">
                      {range(domain.start_page, domain.end_page)}
                    </span>
                  </div>
                  {domain.topics.length > 0 && (
                    <ul className="context-map-topics">
                      {domain.topics.map((topic, index) => (
                        <li key={index}>
                          {(typeof topic === "string" || !topic.subtopics?.length) && <>
                            <span>{typeof topic === "string" ? topic : topic.name}</span>
                            <span className="console-muted text-sm">
                              {typeof topic === "string"
                                ? `${range(domain.start_page, domain.end_page)} · domain range`
                                : range(topic.start_page, topic.end_page)}
                            </span>
                          </>}
                          {preview &&
                            typeof topic !== "string" &&
                            (topic.reviewed !== true ||
                              topic.review_version !== 2) && (
                              <span
                                className="inline-flex items-center gap-2 console-muted text-sm"
                                role="status"
                              >
                                <span
                                  className="loading loading-spinner loading-xs"
                                  aria-hidden="true"
                                />
                                Generating details…
                              </span>
                            )}
                          {typeof topic !== "string" &&
                            !!(
                              topic.subtopics?.length ||
                              topic.off_topic?.length ||
                              topic.references?.length
                            ) && (
                              <div className="context-topic-findings console-muted text-sm">
                                {!!topic.subtopics?.length && (
                                  <table className="context-subtopics-table">
                                    <thead><tr><th scope="col">{topic.name}</th><th scope="col">{range(topic.start_page, topic.end_page)}</th></tr></thead>
                                    <tbody>{topic.subtopics.map((finding, i) => (
                                      <tr key={i}><td>{finding.description}</td><td>{pageNumbers(finding.start_page, finding.end_page)}</td></tr>
                                    ))}</tbody>
                                  </table>
                                )}
                                {!!topic.off_topic?.length && (
                                  <table className="context-subtopics-table">
                                    <thead><tr><th scope="col">Off-topic</th><th scope="col">Pages</th></tr></thead>
                                    <tbody>{topic.off_topic.map((finding, i) => (
                                      <tr key={i}><td>{finding.description}</td><td>{pageNumbers(finding.start_page ?? finding.page!, finding.end_page ?? finding.page!)}</td></tr>
                                    ))}</tbody>
                                  </table>
                                )}
                                {topic.references
                                  ?.filter((ref) => {
                                    const first =
                                        ref.start_page ?? ref.target_page,
                                      last = ref.end_page ?? ref.target_page;
                                    return (
                                      first !== undefined &&
                                      last !== undefined &&
                                      (last < topic.start_page ||
                                        first > topic.end_page)
                                    );
                                  })
                                  .map((ref, i) => (
                                    <p key={`ref-${i}`}>
                                      <strong>Related detail:</strong>{" "}
                                      {ref.description} —{" "}
                                      {range(
                                        ref.start_page ?? ref.target_page!,
                                        ref.end_page ?? ref.target_page!,
                                      )}
                                    </p>
                                  ))}
                              </div>
                            )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}
          <button type="button" className="btn btn-sm console-secondary mt-3" onClick={() => { if (details.current) details.current.open = false; }}>
            Close
          </button>
        </div>
      </details>
      {!preview && (
        <div className="context-map-switch-control">
          <span className="console-muted text-sm">
            {map.enabled ? "Enabled" : "Disabled"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={map.enabled}
            aria-label="Use file map for Responses API"
            disabled={saving}
            className="context-map-switch"
            onClick={() => void toggle()}
          >
            <span aria-hidden="true" />
          </button>
        </div>
      )}
      {error && (
        <p className="console-error text-sm mt-2" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
