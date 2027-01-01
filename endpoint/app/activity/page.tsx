"use client";
import { createAuthClient } from "better-auth/react";
import { useEffect, useState } from "react";
import ConsoleHeader from "../components/ConsoleHeader";
import ActivityList from "../components/ActivityList";
const client = createAuthClient();
export default function ActivityPage() {
 const { data: session, isPending } = client.useSession();
 const [domain, setDomain] = useState("");
 useEffect(() => { setDomain(new URL(window.location.href).searchParams.get("domain") || ""); }, []);
 function changeDomain(value: string) { setDomain(value); const url = new URL(window.location.href); if (value) url.searchParams.set("domain", value); else url.searchParams.delete("domain"); window.history.replaceState(window.history.state, "", url); }
 return <main className="mx-auto max-w-6xl px-5 pt-0 pb-8 md:px-10"><ConsoleHeader signedIn={!!session} />{isPending ? <p className="py-10">Loading…</p> : !session ? <p className="py-10">Please <a className="activity-link" href="/">sign in</a> to view request activity.</p> : <><div className="py-12"><p className="console-accent uppercase tracking-widest text-xs font-bold">Private workspace</p><h1 className="console-page-title mt-3">Request <span>activity.</span></h1><p className="console-muted mt-3">Requests are stored in full and sent to the configured screening provider.</p></div><ActivityList domain={domain} onDomainChange={changeDomain} endpointDomains={[]} /></>}</main>;
}
