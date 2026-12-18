'use client';

import { createAuthClient } from 'better-auth/react';
import ConsoleHeader from '../components/ConsoleHeader';
import ReleaseNotice from '../components/ReleaseNotice';

const client = createAuthClient();

export default function UpdatePage() {
  const { data: session, isPending } = client.useSession();
  return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10">
    <ConsoleHeader signedIn={!!session}/>
    {isPending ? <p className="py-10">Loading…</p> : !session ?
      <p className="py-10">Please <a className="activity-link" href="/">sign in</a> to view updates.</p> :
      <>
        <div className="py-12">
          <p className="console-accent uppercase tracking-widest text-xs font-bold">Private workspace</p>
          <h1 className="console-page-title mt-3">Endpoint <span>updates.</span></h1>
          <p className="console-muted mt-3">Check your installed version and find the latest release.</p>
        </div>
        <ReleaseNotice/>
      </>}
  </main>;
}
