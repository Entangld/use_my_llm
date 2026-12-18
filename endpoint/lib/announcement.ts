type Version = [number, number, number];

function parseVersion(value: unknown): Version | null {
  if (typeof value !== 'string') return null;
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every(Number.isSafeInteger) ? parts as Version : null;
}

function compare(left: Version, right: Version): number {
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

export function matchingAnnouncement(data: unknown, currentVersion: string): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { minVersion, maxVersion, message } = data as Record<string, unknown>;
  if (typeof message !== 'string' || !message.trim()) return null;
  const current = parseVersion(currentVersion);
  const min = minVersion === null ? null : parseVersion(minVersion);
  const max = maxVersion === null ? null : parseVersion(maxVersion);
  if (!current || (minVersion !== null && !min) || (maxVersion !== null && !max)) return null;
  if (min && max && compare(min, max) > 0) return null;
  if ((min && compare(current, min) < 0) || (max && compare(current, max) > 0)) return null;
  return message.trim();
}
