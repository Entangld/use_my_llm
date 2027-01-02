"use client";
type Props = {
  phase: "index" | "review";
  detailed: boolean;
  completedPages: number;
  totalPages: number;
  reviewedDomains?: number;
  totalDomains?: number;
  currentDomain?: string | null;
};
export default function ContextMapProgress({ phase }: Props) {
  const message =
    phase === "review"
      ? "Extracting details and subtopics"
      : "Organizing the document into topics and page ranges…";
  return (
    <div className="context-map-progress mt-3" role="status">
      <p className="flex items-center gap-2 console-muted text-sm">
        <span
          className="loading loading-spinner loading-sm"
          aria-hidden="true"
        />
        {message}
      </p>
    </div>
  );
}
