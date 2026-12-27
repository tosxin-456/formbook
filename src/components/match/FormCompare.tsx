"use client";

import { useState } from "react";
import type { PlayedMatch } from "@/lib/platform/queries";
import { day } from "@/lib/format";

type Venue = "all" | "same";
const mean = (v: (number | null)[]) => { const k = v.filter((x): x is number => x != null); return k.length ? k.reduce((a, b) => a + b, 0) / k.length : null; };
const ratio = (a: number | null, b: number | null) => (a != null && b ? a / b : null);

const STATS: { label: string; get: (l: PlayedMatch[]) => number | null; lowerIsBetter?: boolean; percent?: boolean }[] = [
  { label: "Points per match", get: (l) => mean(l.map((m) => (m.gf > m.ga ? 3 : m.gf === m.ga ? 1 : 0))) },
  { label: "Goals scored", get: (l) => mean(l.map((m) => m.gf)) },
  { label: "Goals conceded", get: (l) => mean(l.map((m) => m.ga)), lowerIsBetter: true },
  { label: "Expected goals (xG)", get: (l) => mean(l.map((m) => m.xf)) },
  { label: "Expected goals against", get: (l) => mean(l.map((m) => m.xa)), lowerIsBetter: true },
  { label: "Shots", get: (l) => mean(l.map((m) => m.sf)) },
  { label: "Shots on target", get: (l) => mean(l.map((m) => m.stf)) },
  { label: "Shots on target faced", get: (l) => mean(l.map((m) => m.sta)), lowerIsBetter: true },
  { label: "Shots that became goals", get: (l) => { const s = l.filter((m) => m.sf != null); return ratio(mean(s.map((m) => m.gf)), mean(s.map((m) => m.sf))); }, percent: true },
  { label: "Corners won", get: (l) => mean(l.map((m) => m.cf)) },
  { label: "Clean sheets", get: (l) => mean(l.map((m) => (m.ga === 0 ? 1 : 0))), percent: true },
];

const TONE = { W: "bg-accent text-ink", D: "bg-foreground/15", L: "bg-danger text-ink" };
function Strip({ list }: { list: PlayedMatch[] }) {
  return (
    <ol className="flex flex-wrap gap-1" aria-label="Results, oldest first">
      {[...list].reverse().map((m) => {
        const r = m.gf > m.ga ? "W" : m.gf === m.ga ? "D" : "L";
        return <li key={m.id} title={`${day(m.date)}: ${m.home ? "home to" : "away at"} ${m.opponent}, ${m.gf}–${m.ga}`} className={`flex h-6 w-6 items-center justify-center rounded-[3px] text-xs font-bold ${TONE[r]}`}>{r}</li>;
      })}
    </ol>
  );
}

export function FormCompare({ home, away, homeName, awayName }: { home: PlayedMatch[]; away: PlayedMatch[]; homeName: string; awayName: string }) {
  const [n, setN] = useState(10), [venue, setVenue] = useState<Venue>("all");
  const H = home.filter((m) => venue === "all" || m.home).slice(0, n), A = away.filter((m) => venue === "all" || !m.home).slice(0, n);
  const rows = STATS.map((s) => ({ ...s, h: s.get(H), a: s.get(A) }));
  const missing = rows.filter((r) => r.h == null || r.a == null).map((r) => r.label.toLowerCase());
  const show = (v: number, p?: boolean) => (p ? `${Math.round(v * 100)}%` : v.toFixed(2));
  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <div className="flex gap-1" role="group" aria-label="How many matches">{[5, 10, 15].map((k) => <button key={k} type="button" className="btn" aria-pressed={n === k} onClick={() => setN(k)}>Last {k}</button>)}</div>
        <div className="flex gap-1" role="group" aria-label="Which matches">
          <button type="button" className="btn" aria-pressed={venue === "all"} onClick={() => setVenue("all")}>All</button>
          <button type="button" className="btn" aria-pressed={venue === "same"} onClick={() => setVenue("same")}>Home side at home, away side away</button>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-6">
        <div><p className="mb-1.5 font-semibold">{homeName}</p><Strip list={H} /></div>
        <div className="flex flex-col items-end"><p className="mb-1.5 font-semibold">{awayName}</p><Strip list={A} /></div>
      </div>
      <table className="mt-5 w-full text-sm">
        <caption className="sr-only">Average per match over the chosen matches</caption>
        <thead className="sr-only"><tr><th>{homeName}</th><th>Statistic</th><th>{awayName}</th></tr></thead>
        <tbody>
          {rows.filter((r) => r.h != null && r.a != null).map((r) => {
            const t = r.h! + r.a! || 1, hb = r.lowerIsBetter ? r.h! < r.a! : r.h! > r.a!, ab = r.lowerIsBetter ? r.a! < r.h! : r.a! > r.h!;
            return (
              <tr key={r.label} className="border-t border-panel-border">
                <td className={`w-14 py-2 font-mono ${hb ? "font-bold" : "text-foreground-muted"}`}>{show(r.h!, r.percent)}</td>
                <td className="px-2 py-2">
                  <span className="block text-center text-xs text-foreground-muted">{r.label}</span>
                  <span className="mt-1 flex h-1.5 gap-[2px]" aria-hidden="true"><span className="rounded-l-sm transition-[width]" style={{ width: `${(r.h! / t) * 100}%`, background: "var(--home-color)" }} /><span className="flex-1 rounded-r-sm" style={{ background: "var(--away-color)" }} /></span>
                </td>
                <td className={`w-14 py-2 text-right font-mono ${ab ? "font-bold" : "text-foreground-muted"}`}>{show(r.a!, r.percent)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-foreground-muted">Averages per match, all league matches on record. Bold marks the better side.{missing.length > 0 && ` Not available for this pairing: ${missing.join(", ")}.`}</p>
    </div>
  );
}
