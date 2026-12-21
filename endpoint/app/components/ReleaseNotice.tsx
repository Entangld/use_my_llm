'use client';

import { useEffect, useState } from 'react';
import { FiArrowUpCircle } from 'react-icons/fi';

type ReleaseInfo = {
  currentVersion: string;
  currentCommit: string | null;
  latestVersion?: string;
  releaseUrl?: string;
  status: 'update_available' | 'up_to_date' | 'ahead' | 'diverged' | 'version_update' | 'unknown' | 'no_release' | 'unavailable';
};

export default function ReleaseNotice() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/release', { cache: 'no-store', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Release check failed'); return response.json(); })
      .then(data => setRelease(data))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  if (error) return <p className="console-error" role="alert">Could not load release status. Please check your connection and try again.</p>;
  if (!release) return <p className="console-muted" role="status">Checking release status…</p>;
  const messages: Record<ReleaseInfo['status'], string> = {
    update_available: `A newer release, ${release.latestVersion}, is available.`,
    version_update: `A newer version, ${release.latestVersion}, is available. This comparison uses the version number because the deployment’s commit could not be verified.`,
    up_to_date: 'This deployment matches the latest release.',
    ahead: 'This deployment contains commits newer than the latest release.',
    diverged: 'This deployment has custom changes and its history differs from the latest release.',
    unknown: 'The deployment’s relationship to the latest release could not be verified.',
    no_release: 'No published release was found yet.',
    unavailable: 'The release check is currently unavailable.',
  };
  const available = release.status === 'update_available' || release.status === 'version_update';
  return <section className="card console-card border mb-6" aria-labelledby="release-status-title">
    <div className="card-body">
      <h2 id="release-status-title" className="card-title">{available ? 'Update available' : 'Release status'}</h2>
      <p className="console-muted">Installed version {release.currentVersion}{release.currentCommit ? ` · commit ${release.currentCommit.slice(0, 7)}` : ''}</p>
      <p role="status" className={available ? 'release-available' : undefined}>{available && <FiArrowUpCircle aria-hidden="true"/>}<span>{messages[release.status]}</span></p>
      {release.releaseUrl && <div className="flex flex-wrap gap-4 mt-2">
        <a className="activity-link" href={release.releaseUrl}>View {release.latestVersion} release notes</a>
        {available && <a className="activity-link" href="https://usemyllm.dev/update">Update instructions</a>}
      </div>}
    </div>
  </section>;
}
