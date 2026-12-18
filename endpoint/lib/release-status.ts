export type ReleaseStatus = 'update_available' | 'up_to_date' | 'ahead' | 'diverged' | 'version_update' | 'unknown';

function versionParts(version: string): number[] | null {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  return match ? match.slice(1).map(Number) : null;
}

export function releaseStatus(current: string, latest: string, comparison?: string): ReleaseStatus {
  if (comparison === 'behind') return 'update_available';
  if (comparison === 'identical') return 'up_to_date';
  if (comparison === 'ahead') return 'ahead';
  if (comparison === 'diverged') return 'diverged';
  const installed = versionParts(current), available = versionParts(latest);
  if (!installed || !available) return 'unknown';
  for (let index = 0; index < 3; index++) {
    if (available[index] > installed[index]) return 'version_update';
    if (available[index] < installed[index]) return 'unknown';
  }
  return 'unknown';
}
