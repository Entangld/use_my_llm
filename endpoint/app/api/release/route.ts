import { isAdmin } from '../../../lib/auth';
import { releaseStatus } from '../../../lib/release-status';
import { version } from '../../../package.json';

const api = 'https://api.github.com/repos/Entangld/use_my_llm';
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'use-my-llm-release-check' };
const options = () => ({ headers, cache: 'no-store' as const, signal: AbortSignal.timeout(5000) });
const noStore = { 'Cache-Control': 'private, no-store' };

export async function GET(req: Request) {
  if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: noStore });
  const currentVersion = `v${version}`;
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  const currentCommit = sha && /^[0-9a-f]{40}$/i.test(sha) ? sha : null;
  const base = { currentVersion, currentCommit };
  try {
    const response = await fetch(`${api}/releases/latest`, options());
    if (response.status === 404) return Response.json({ ...base, status: 'no_release' }, { headers: noStore });
    if (!response.ok) throw new Error('Release lookup failed');
    const release = await response.json();
    const tag = release?.tag_name;
    if (typeof tag !== 'string' || !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag) || release.draft !== false || release.prerelease !== false) {
      throw new Error('Invalid release');
    }
    let comparison: string | undefined;
    if (currentCommit) {
      try {
        const compare = await fetch(`${api}/compare/${encodeURIComponent(tag)}...${currentCommit}?per_page=1`, options());
        if (compare.ok) comparison = (await compare.json()).status;
      } catch { /* The version comparison remains available when GitHub cannot compare a fork. */ }
    }
    return Response.json({ ...base, latestVersion: tag, status: releaseStatus(currentVersion, tag, comparison), releaseUrl: `https://github.com/Entangld/use_my_llm/releases/tag/${encodeURIComponent(tag)}` }, { headers: noStore });
  } catch {
    return Response.json({ ...base, status: 'unavailable' }, { headers: noStore });
  }
}
