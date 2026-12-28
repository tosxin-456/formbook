import { rankHref } from "@/lib/paths";
import { ArrowLeft, CircleCheck, CircleX, Link2, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/layout/Link";
import { SyncButton, SyncStatus } from "@/components/data/SyncPanel";
import { SetupNotice } from "@/components/match/SetupNotice";
import { num, pct, stamp } from "@/lib/format";
import { getDb } from "@/lib/platform/db";
import { getLinks, getPlayerSources, getPoolCoverage, notConnected, type PlayerSource } from "@/lib/platform/scoring/coverage";

export const metadata: Metadata = { title: "Player data coverage | Formbook" };
export const dynamic = "force-static";
const STATE: Record<PlayerSource["state"], string> = { connected: "Connected", partial: "Partly synced", failed: "Last sync failed", running: "Syncing now", never: "Never synced", "needs-key": "Not connected, needs a key", "not-used": "Not used" };

export default function PlayerDataPage() {
  if (!getDb()) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><h1 className="font-display text-3xl">Player data coverage</h1><div className="mt-6"><SetupNotice what="players" /></div></main>;
  const sources = getPlayerSources(), pools = getPoolCoverage(), links = getLinks();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link href="/data" className="link inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16} aria-hidden="true" />Data centre</Link>
      <h1 className="mt-1 font-display text-3xl sm:text-4xl">Player data coverage</h1>
      <p className="mt-2 max-w-prose text-foreground-muted">What we hold on players, what&apos;s missing, and what each source lets you do with it. The numbers are counted from the database.</p>
      <div className="mt-4"><SyncStatus needsToken={!!process.env.ADMIN_TOKEN} hosted={!!process.env.VERCEL} /><SyncButton command="scores" label="Match players and score again" /></div>

      <h2 className="mt-9 font-display text-2xl">Can each position be scored?</h2>
      <p className="mt-1 max-w-prose text-sm text-foreground-muted">How much of each position&apos;s score can be measured. Below 70% there&apos;s no score.</p>
      <div className="panel mt-3 overflow-x-auto"><table className="w-full min-w-[46rem] text-sm"><thead><tr className="text-left text-xs text-foreground-muted"><th className="px-4 py-3 font-normal">Competition</th><th className="font-normal">Players</th><th className="font-normal">Ages known</th>{pools[0]?.byModel.map((m) => <th key={m.id} className="pr-3 text-right font-normal" title={m.name}>{m.id === "DM" ? "CDM" : m.id === "AM" ? "CAM" : m.id}</th>)}</tr></thead>
        <tbody>{pools.map((p) => <tr key={p.id} className="border-t border-panel-border"><th className="px-4 py-2.5 text-left font-semibold"><Link className="hover:underline" href={rankHref({ in: p.id })}>{p.label}</Link></th><td>{num(p.players)}</td><td>{p.entries ? pct(p.ages / p.entries) : "None"}</td>{p.byModel.map((m) => <td key={m.id} className={`pr-3 text-right ${m.coverage != null && m.coverage < 0.7 ? "text-foreground-muted" : "font-semibold"}`}>{m.coverage == null ? "None" : m.n < 15 ? `${pct(m.coverage)}, few` : pct(m.coverage)}</td>)}</tr>)}</tbody></table></div>
      <p className="mt-2 text-xs text-foreground-muted">&quot;Few&quot; means under 15 players qualify, so they&apos;re listed but not scored.</p>

      <h2 className="mt-10 font-display text-2xl">Sources</h2>
      <ul className="mt-3 space-y-4">{sources.map((s) => (
        <li key={s.id} className="panel p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-display text-xl"><a href={s.website} target="_blank" rel="noopener noreferrer" className="hover:underline">{s.name}</a></h3><span className={`text-sm font-semibold ${s.state === "connected" || s.state === "running" ? "" : "text-warning"}`}>{STATE[s.state]}</span></div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            {([["Price", s.price], ["Players", s.players ? num(s.players) : "None yet"], ["Appearances", s.appearances == null ? "Totals only" : num(s.appearances)], ["Last synced", stamp(s.lastSync)]] as const).map(([a, b]) => <div key={a}><dt className="text-xs text-foreground-muted">{a}</dt><dd className="font-semibold">{b}</dd></div>)}
            <div className="col-span-2"><dt className="text-xs text-foreground-muted">Can it be used commercially?</dt><dd>{s.commercial}</dd></div><div className="col-span-2"><dt className="text-xs text-foreground-muted">Request limits</dt><dd>{s.limits}</dd></div>
          </dl>
          <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2"><div><p className="flex items-center gap-2 font-semibold"><CircleCheck size={16} className="text-accent" aria-hidden="true" />Records</p><p className="mt-1 text-foreground-muted">{s.has.join(", ")}.</p></div><div><p className="flex items-center gap-2 font-semibold"><CircleX size={16} className="text-flood" aria-hidden="true" />Leaves out</p><p className="mt-1 text-foreground-muted">{s.lacks.join(", ")}.</p></div></div>
          {s.warnings.length > 0 && <ul className="mt-3 space-y-1 text-sm">{s.warnings.map((w) => <li key={w} className="flex gap-2"><TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />{w}</li>)}</ul>}
          {s.competitions.length > 0 && <details className="mt-3 text-sm"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">Competitions and seasons ({s.competitions.length})</summary><ul className="space-y-1">{s.competitions.map((c) => <li key={c.name}>{c.name}: {c.seasons.join(", ")} <span className="text-foreground-muted">({num(c.players)} player records)</span></li>)}</ul></details>}
        </li>))}</ul>

      <h2 className="mt-10 font-display text-2xl">Looked at, not connected</h2>
      <ul className="mt-3 space-y-3">{notConnected().map((n) => <li key={n.name} className="max-w-prose text-sm"><a href={n.website} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">{n.name}</a> <span className="text-foreground-muted">({n.price.toLowerCase()})</span><br />{n.why}</li>)}</ul>

      <h2 className="mt-10 flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Link2 size={19} aria-hidden="true" /></span>Is it the same person?</h2>
      <p className="mt-2 max-w-prose text-sm text-foreground-muted">Records are joined across sources only when the name and something else agree. When there&apos;s doubt they stay apart.</p>
      {links.joined.length + links.apart.length ? <div className="mt-3 grid gap-4 sm:grid-cols-2">{([["Joined", links.joined], ["Kept apart", links.apart]] as const).map(([t, l]) => <div key={t} className="panel p-5 text-sm"><h3 className="font-semibold">{t}: {num(l.reduce((s, r) => s + r.n, 0))}</h3><ul className="mt-2 space-y-1.5">{l.map((r) => <li key={r.source + r.evidence} className="flex justify-between gap-4"><span>{r.evidence} <span className="text-foreground-muted">({sources.find((s) => s.id === r.source)?.name ?? r.source})</span></span><b>{num(r.n)}</b></li>)}</ul></div>)}</div> : <p className="mt-3 text-sm">Not matched yet.</p>}
    </main>
  );
}
