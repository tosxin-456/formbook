import { Globe, ScrollText, ShieldCheck, Trophy } from "lucide-react";
import { getConflicts, getCoverage, getInventory, getRuns, getSources, type SourceStatus } from "@/lib/platform/queries";
import { getDb } from "@/lib/platform/db";
import Link from "@/components/layout/Link";
import { SyncButton, SyncStatus } from "@/components/data/SyncPanel";
import { SetupNotice } from "@/components/match/SetupNotice";
import { Flag } from "@/components/layout/Crest";
import { fullDate, num, pct, stamp } from "@/lib/format";

export const metadata = { title: "Data centre | Formbook" };
export const dynamic = "force-static";

const STATE: Record<SourceStatus["state"], [string, string]> = {
  connected: ["Connected", "bg-accent text-ink"], partial: ["Partly synced", "bg-warning/15 text-warning"], failed: ["Failing", "bg-danger text-ink"], running: ["Syncing now", "bg-secondary text-ink"],
  never: ["Never synced", "bg-background-elevated"], "needs-key": ["Needs a key", "bg-warning/15 text-warning"], "not-used": ["Not used", "bg-background-elevated text-foreground-muted"],
};
const STALE_HOURS = 36;

function Fact({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-foreground-muted">{label}</dt><dd className="font-semibold">{value}</dd></div>;
}

function SourceCard({ s, now }: { s: SourceStatus; now: number }) {
  const [word, tone] = STATE[s.state], stale = s.state === "connected" && s.info.id !== "statsbomb" && s.lastSuccess && now - Date.parse(s.lastSuccess) > STALE_HOURS * 3_600_000;
  const warn = [stale && "Not updated for over a day and a half.", s.missingFiles > 0 && `${num(s.missingFiles)} season files don't exist at the source or hold another league, so they were skipped.`, s.note, s.quota && s.quota.remaining < 10 && "Nearly out of requests."].filter(Boolean);
  return (
    <li className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="font-display text-lg font-bold"><a className="hover:underline" href={s.info.website} target="_blank" rel="noopener noreferrer">{s.info.name}</a></h3><p className="text-sm text-foreground-muted">{s.info.category}</p></div>
        <span className={`rounded px-2 py-1 text-xs font-semibold ${tone}`}>{word}</span>
      </div>
      <p className="mt-3 text-sm">{s.info.finding}</p>
      <p className="mt-1 text-xs text-foreground-muted">{s.info.terms}</p>
      {s.info.access !== "blocked" && (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <Fact label="Last success" value={stamp(s.lastSuccess)} />
          <Fact label="Last attempt" value={stamp(s.lastAttempt)} />
          <Fact label="Matches seen" value={num(s.records)} />
          <Fact label="Competitions" value={String(s.competitions)} />
          <Fact label="Seasons" value={s.seasons ? `${s.seasons[0]} to ${s.seasons[1]}` : "None"} />
          <Fact label="Failed requests" value={`${num(s.failedRequests)} of ${num(s.requests)}`} />
          <Fact label="Allowance left" value={s.quota ? `${num(s.quota.remaining)}${s.quota.limit ? ` of ${num(s.quota.limit)}` : ""}` : s.info.access === "key" ? "Unknown until used" : "No limit published"} />
        </dl>
      )}
      {warn.length > 0 && <ul className="mt-3 space-y-1 text-sm text-warning">{warn.map((w) => <li key={String(w)}>{w}</li>)}</ul>}
      {s.state === "needs-key" && <p className="mt-3 text-sm">Get a key from the provider, then add it to <code>.env.local</code> as <code className="font-semibold">{s.info.envKey}</code> and restart the app. The key stays on the server.</p>}
      {s.ready && s.info.jobs.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{s.info.jobs.map((j) => <SyncButton key={j.id} command={j.id === "backfill" ? "backfill" : "sync"} source={j.id === "backfill" ? undefined : s.info.id} label={j.label} help={j.help} />)}</div>}
    </li>
  );
}

export default async function DataPage() {
  if (!getDb()) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><h1 className="mb-6 font-display text-3xl font-bold">Data centre</h1><SetupNotice what="records" /></main>;
  const sources = getSources(), inv = getInventory()!, runs = getRuns(), coverage = getCoverage(), conflicts = getConflicts(), now = new Date().getTime();
  const used = sources.filter((s) => s.info.access !== "blocked"), unused = sources.filter((s) => s.info.access === "blocked");
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Data centre</h1>
      <p className="mt-2 max-w-prose text-sm text-foreground-muted">Where every number comes from, how fresh it is, and what couldn&apos;t be collected. <Link href="/data/players" className="link">See what we hold on players</Link>.</p>
      <div className="panel mt-6 flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="min-w-0 flex-1"><p className="font-semibold">Refresh everything</p><p className="mb-3 text-sm text-foreground-muted">Fetches new results, fixtures, odds and injuries, then predicts again.</p><SyncStatus needsToken={!!process.env.ADMIN_TOKEN} hosted={!!process.env.VERCEL} /></div>
        <div className="flex gap-2"><SyncButton command="refresh" label="Refresh now" solid /><SyncButton command="predict" label="Predict only" help="Recalculate from the data already stored" /></div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-panel-border bg-panel-border text-sm sm:grid-cols-4">
        {([["Matches", inv.fixtures], ["Finished", inv.finished], ["Teams", inv.teams], ["Player records", inv.players], ["Match statistics", inv.stats], ["Odds", inv.odds], ["Expected goals", inv.xg], ["Shots located", inv.shots]] as const).map(([l, v]) => <div key={l} className="bg-panel p-4"><dt className="text-xs text-foreground-muted">{l}</dt><dd className="font-display text-xl font-bold">{num(v)}</dd></div>)}
      </dl>
      <h2 className="flex items-center gap-3 mt-10 font-display text-xl font-bold"><span className="icon-tile"><Globe size={19} aria-hidden="true" /></span>Sources</h2>
      <ul className="mt-4 grid items-start gap-4 lg:grid-cols-2">{used.map((s) => <SourceCard key={s.info.id} s={s} now={now} />)}</ul>
      <details className="panel mt-4 p-5"><summary className="cursor-pointer font-semibold">Looked at and not used ({unused.length})</summary><ul className="mt-3 space-y-3 text-sm">{unused.map((s) => <li key={s.info.id}><b>{s.info.name}.</b> {s.info.finding} <span className="text-foreground-muted">{s.info.terms}</span></li>)}</ul></details>

      <h2 className="flex items-center gap-3 mt-10 font-display text-xl font-bold"><span className="icon-tile"><ShieldCheck size={19} aria-hidden="true" /></span>Checks</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="panel p-5 text-sm"><p className="font-semibold">Possible duplicates: {num(inv.duplicates)}</p><p className="mt-1 text-foreground-muted">Same teams, same ground, within three days of each other.</p></div>
        <div className="panel p-5 text-sm"><p className="font-semibold">Results that sources disagree on: {num(inv.conflicts)}</p>{conflicts.length ? <ul className="mt-2 space-y-1">{conflicts.map((c) => <li key={c.date + c.home + c.source}>{fullDate(c.date)}, {c.home} v {c.away}: kept {c.kept_value} from {c.kept_source}, {c.source} says {c.value}</li>)}</ul> : <p className="mt-1 text-foreground-muted">When two sources differ, the more reliable one is kept and the other is listed here.</p>}</div>
      </div>

      <h2 className="flex items-center gap-3 mt-10 font-display text-xl font-bold"><span className="icon-tile"><Trophy size={19} aria-hidden="true" /></span>Coverage by league</h2>
      <div className="panel mt-4 max-h-[28rem] overflow-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="sticky top-0 bg-panel text-left text-xs text-foreground-muted"><tr>{["League", "Matches", "From", "Latest result", "Have shots", "Have odds"].map((h, i) => <th key={h} className={`px-4 py-2.5 font-semibold ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{coverage.map((c) => <tr key={c.id} className="border-t border-panel-border"><td className="px-4 py-2"><span className="flex items-center gap-2"><Flag country={c.country} />{c.name}</span></td><td className="px-4 text-right font-mono">{num(c.matches)}</td><td className="px-4 text-right font-mono">{c.first}</td><td className="px-4 text-right">{fullDate(c.last)}</td><td className="px-4 text-right font-mono">{pct(c.shots)}</td><td className="px-4 text-right font-mono">{pct(c.odds)}</td></tr>)}</tbody>
        </table>
      </div>

      <h2 className="flex items-center gap-3 mt-10 font-display text-xl font-bold"><span className="icon-tile"><ScrollText size={19} aria-hidden="true" /></span>Import log</h2>
      <ul className="panel mt-4 divide-y divide-panel-border text-sm">
        {runs.map((r) => (
          <li key={r.id}><details className="px-4 py-3">
            <summary className="cursor-pointer"><b>{sources.find((s) => s.info.id === r.source)?.info.name ?? r.source}</b>, {r.job}, {stamp(r.started_at)}: <span className={r.status === "failed" ? "font-semibold text-danger" : r.status === "partial" ? "font-semibold text-warning" : ""}>{r.status === "ok" ? "finished" : r.status}</span></summary>
            <p className="mt-2 text-foreground-muted">{num(r.inserted)} added, {num(r.updated)} updated, {num(r.duplicates)} already stored, {num(r.rejected)} rejected, {num(r.failed)} failed.{r.message && ` ${r.message}`}</p>
            {r.log.length > 0 && <ul className="mt-2 max-h-48 overflow-auto text-xs">{r.log.map((l, i) => <li key={i} className={l.level === "error" ? "text-danger" : l.level === "warn" ? "text-warning" : "text-foreground-muted"}>{l.message}</li>)}</ul>}
          </details></li>
        ))}
      </ul>
    </main>
  );
}
