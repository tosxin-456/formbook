"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

interface Status { running: { command: string; startedAt: string } | null; last: { command: string; ok: boolean; finishedAt: string; tail: string } | null; allowed: boolean; reason?: string }

const post = (body: object, token: string) => fetch("/api/data/sync", { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-admin-token": token } : {}) }, body: JSON.stringify(body) });
const EVENT = "formbook:sync";

/** Starts a job. The panel at the top of the page listens for the event and follows it. */
export function SyncButton({ command, source, label, help, solid }: { command: "refresh" | "sync" | "backfill" | "predict" | "scores"; source?: string; label: string; help?: string; solid?: boolean }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setError("");
    try {
      const res = await post({ command, source }, sessionStorage.getItem("formbook-admin") ?? "");
      if (!res.ok) setError((await res.json()).error ?? "The job didn't start."); else window.dispatchEvent(new Event(EVENT));
    } catch { setError("Couldn't reach the server. Check that the app is still running."); }
    setBusy(false);
  };
  return <span className="inline-flex flex-col gap-1"><button type="button" className={`btn ${solid ? "btn-solid" : ""}`} onClick={run} disabled={busy} title={help}>{label}</button>{error && <span role="alert" className="max-w-60 text-xs text-danger">{error}</span>}</span>;
}

/** Imports can't run on the public site, so there it asks the server nothing. */
export function SyncStatus({ needsToken, hosted }: { needsToken: boolean; hosted: boolean }) {
  return hosted ? <p className="text-sm text-foreground-muted">This is a copy of the data. Imports run on the computer that holds the original.</p> : <LiveStatus needsToken={needsToken} />;
}
function LiveStatus({ needsToken }: { needsToken: boolean }) {
  const [s, setS] = useState<Status | null>(null), [token, setToken] = useState(""), router = useRouter(), [, refresh] = useTransition();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, was = false, gone = false;
    const look = async () => {
      clearTimeout(timer);
      try {
        const now = await (await fetch("/api/data/status")).json() as Status;
        if (gone) return;
        setS(now);
        if (was && !now.running) refresh(() => router.refresh());
        was = !!now.running;
        if (now.running) timer = setTimeout(look, 2500);
      } catch { if (!gone) timer = setTimeout(look, 8000); }
    };
    look();
    window.addEventListener(EVENT, look);
    return () => { gone = true; clearTimeout(timer); window.removeEventListener(EVENT, look); };
  }, [router]);
  return (
    <div aria-live="polite" className="text-sm">
      {needsToken && <label className="mb-3 block text-xs">Admin token<input type="password" className="field mt-1 block w-full max-w-xs" autoComplete="off" value={token} onChange={(e) => { setToken(e.target.value); sessionStorage.setItem("formbook-admin", e.target.value); }} /></label>}
      {s && !s.allowed && <p className="text-warning">{s.reason}</p>}
      {s?.running && <p className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" aria-hidden="true" />Running: {s.running.command}. You can leave this page.</p>}
      {s && !s.running && s.last && <details className={s.last.ok ? "" : "text-danger"}><summary className="cursor-pointer">{s.last.ok ? "Last job finished" : "Last job failed"}: {s.last.command}</summary><pre className="mt-2 max-h-56 overflow-auto rounded bg-night p-3 text-xs">{s.last.tail}</pre></details>}
    </div>
  );
}
