"use client";

import { Scale, TriangleAlert } from "lucide-react";
import Link from "@/components/layout/Link";
import { useEffect, useState } from "react";
import { Badge, TONES } from "@/components/players/CompareCharts";
import type { ScoreComparison } from "@/lib/platform/scoring/compare";

function Bars({ values, text }: { values: (number | null)[]; text?: (string | null)[] }) {
  return <div className="space-y-1.5">{values.map((v, i) => (
    <div key={i} className="grid grid-cols-[1.25rem_1fr_5.5rem] items-center gap-2 text-sm"><Badge i={i} small />
      <span className="relative block h-2.5 rounded-full bg-background">{v != null && <span className="block h-full rounded-full" style={{ width: `${Math.max(2, v)}%`, background: TONES[i] }} />}<span className="absolute inset-y-0 left-1/2 w-0.5 bg-foreground/50" aria-hidden="true" /></span>
      <span className="text-right tabular-nums">{v == null ? <span className="text-xs text-foreground-muted">Not recorded</span> : text?.[i] ?? Math.round(v)}</span></div>
  ))}</div>;
}

export function ScoreCompare({ ids, names }: { ids: string; names: Record<string, string> }) {
  const [got, setGot] = useState<{ ids: string; d: ScoreComparison | null } | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/players/scores?ids=${encodeURIComponent(ids)}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: ScoreComparison) => setGot({ ids, d })).catch(() => { if (!stop.signal.aborted) setGot({ ids, d: null }); });
    return () => stop.abort();
  }, [ids]);
  const d = got?.ids === ids ? got.d : undefined;
  if (d === undefined) return <section className="panel p-5 text-sm text-foreground-muted" aria-busy="true">Working out position scores…</section>;
  if (d === null) return <section className="panel p-5 text-sm" role="alert">The position scores didn&apos;t load. Reload the page to try again.</section>;
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Scale size={19} aria-hidden="true" /></span>How well each does his job</h2>
      {d.sides.length > 0 && <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{d.sides.map((s, i) => (
        <li key={s.key} className="rounded-2xl bg-background-elevated p-4"><p className="flex items-start gap-2 font-semibold"><Badge i={i} small /><Link href={`/players/report/${encodeURIComponent(s.key)}?as=${s.model}`} className="min-w-0 break-words hover:underline">{s.name}</Link></p>
          <p className="mt-2"><span className="font-display text-4xl">{s.score == null ? "None" : s.score.toFixed(0)}</span>{s.score != null && <span className="text-sm text-foreground-muted"> out of 100</span>}</p>
          <p className="mt-1 text-sm">{s.job}{s.rank != null && `, number ${s.rank} of ${s.of}`}</p>
          <p className="mt-1 text-xs text-foreground-muted">{s.where}. {s.score == null ? `Only ${Math.round(100 * s.coverage)}% of what the score needs is recorded.` : `${s.trust} trust.`} {Math.round(100 * s.completeness)}% of his job is on record.</p>
          {s.strengths.length > 0 && <p className="mt-2 text-xs"><b>Strong:</b> {s.strengths.join(", ").toLowerCase()}</p>}{s.weaknesses.length > 0 && <p className="mt-1 text-xs"><b>Weaker:</b> {s.weaknesses.join(", ").toLowerCase()}</p>}</li>
      ))}</ul>}
      {d.missing.length > 0 && <p className="mt-4 max-w-prose text-sm text-foreground-muted">No position score for {d.missing.map((k) => names[k] ?? "one player").join(", ")}: he didn&apos;t play enough there, or that season has no detailed record.</p>}
      {d.words.length > 0 && <div className="mt-6 max-w-prose space-y-2"><h3 className="font-display text-lg">What you gain and give up</h3>{d.words.map((w) => <p key={w}>{w}</p>)}</div>}
      {d.parts.length > 0 && <div className="mt-6"><h3 className="font-display text-lg">Part by part</h3><p className="mt-1 text-sm text-foreground-muted">The line is the halfway mark among players in that position. The percentage is how much the part counts.</p><ul className="mt-3 grid gap-x-10 gap-y-5 md:grid-cols-2">{d.parts.map((p) => <li key={p.name}><p className="mb-1.5 text-sm font-semibold">{p.name} <span className="font-normal text-foreground-muted">{p.weight}%</span></p><Bars values={p.scores} /></li>)}</ul></div>}
      {d.figures.length > 0 && d.sides.length > 1 && <details className="mt-6"><summary className="flex min-h-11 cursor-pointer items-center font-semibold">Every figure for {d.shared ? "this position" : "both"}</summary><ul className="mt-2 grid gap-x-10 gap-y-5 md:grid-cols-2">{d.figures.map((f) => <li key={f.id}><p className="text-sm font-semibold">{f.name}</p><p className="mb-1.5 text-xs text-foreground-muted">{f.help}</p><Bars values={f.pct} text={f.text} /></li>)}</ul>{d.absent.length > 0 && <p className="mt-4 text-sm text-foreground-muted">Not recorded by any source here: {d.absent.join(", ").toLowerCase()}.</p>}</details>}
      {d.sides.length > 1 && d.cautions.length > 0 && <div className="mt-6 flex gap-3 rounded-2xl bg-warning/10 p-4 text-sm"><TriangleAlert size={19} className="shrink-0 text-warning" aria-hidden="true" /><ul className="space-y-1.5">{d.cautions.map((c) => <li key={c}>{c}</li>)}</ul></div>}
    </section>
  );
}
