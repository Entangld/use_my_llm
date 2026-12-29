export type FileModel = { provider: string; model: string; file_id: string; threshold_percent: number|null };
// Request order determines which applicable override wins; unmapped files use 100%.
export function resolveFileModel(assignments: FileModel[], usage: Map<string, number>, fallback: {provider:string;model:string}, fileIds: string[]) {
 for (const id of fileIds) {
  const item=assignments.find(entry=>entry.file_id===id);
  if (item && (item.threshold_percent===null || (usage.get(id) ?? 100)>=item.threshold_percent)) return item;
 }
 return fallback;
}
