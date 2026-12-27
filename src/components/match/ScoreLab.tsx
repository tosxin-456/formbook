"use client";

import { useMemo, useState } from "react";
import { marketsFrom, outcomes, reconcile, scoreMatrix } from "@/lib/platform/model/markets";
import { pct } from "@/lib/format";

const SHOW = 6;
type Pick = "none" | "home" | "draw" | "away" | "over" | "under" | "btts";
const PICKS: [Pick, string, (h: number, a: number) => boolean][] = [
  ["home", "Home win", (h, a) => h > a], ["draw", "Draw", (h, a) => h === a], ["away", "Away win", (h, a) => h < a],
  ["over", "Over 2.5", (h, a) => h + a > 2], ["under", "Under 2.5", (h, a) => h + a < 3], ["btts", "Both score", (h, a) => h > 0 && a > 0],
];

/** The scoreline grid, plus sliders that let the reader try their own goal expectations. */
export function ScoreLab({ lh, la, p, rho, homeName, awayName }: { lh: number; la: number; p: [number, number, number]; rho: number; homeName: string; awayName: string }) {
  const [h, setH] = useState(lh), [a, setA] = useState(la), [pick, setPick] = useState<Pick>("none");
  const changed = Math.abs(h - lh) > 0.001 || Math.abs(a - la) > 0.001;

  // The published grid is tied to the combined model. A scenario moves by however far the sliders shift the raw grid.
  const { m, o, k } = useMemo(() => {
    const raw = scoreMatrix(h, a, rho);
    let target = p;
    if (changed) {
      const was = outcomes(scoreMatrix(lh, la, rho)), now = outcomes(raw), t = p.map((v, i) => (v * now[i]) / was[i]), s = t[0] + t[1] + t[2];
      target = [t[0] / s, t[1] / s, t[2] / s];
    }
    const grid = reconcile(raw, target);
    return { m: grid, o: target, k: marketsFrom(grid) };
  }, [h, a, lh, la, p, rho, changed]);

  const rule = PICKS.find((x) => x[0] === pick)?.[2];
  const max = Math.max(...m.slice(0, SHOW).flatMap((r) => r.slice(0, SHOW)));
  const values: Record<Exclude<Pick, "none">, number> = { home: o[0], draw: o[1], away: o[2], over: k.over["2.5"], under: 1 - k.over["2.5"], btts: k.btts };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Highlight scorelines for">
          {PICKS.map(([id, label]) => <button key={id} type="button" className="btn" aria-pressed={pick === id} onClick={() => setPick(pick === id ? "none" : id)}>{label}<span className="font-mono">{pct(values[id as Exclude<Pick, "none">])}</span></button>)}
        </div>
        <p className="mb-1 mt-4 text-xs text-foreground-muted">Chance of each score. {homeName} goals run down, {awayName} goals run across.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[17rem] table-fixed border-separate border-spacing-[3px] font-mono text-sm">
            <caption className="sr-only">Chance of each score</caption>
            <thead><tr><td className="w-7" />{Array.from({ length: SHOW }, (_, i) => <th key={i} scope="col" className="pb-1 text-xs font-semibold text-away">{i}</th>)}</tr></thead>
            <tbody>
              {m.slice(0, SHOW).map((row, i) => (
                <tr key={i}>
                  <th scope="row" className="text-xs font-semibold text-home">{i}</th>
                  {row.slice(0, SHOW).map((v, j) => {
                    const on = !rule || rule(i, j), t = v / max;
                    return <td key={j} title={`${homeName} ${i}, ${awayName} ${j}: ${(v * 100).toFixed(1)}%`} className="h-10 rounded-[3px] text-center transition-opacity" style={{ background: `color-mix(in oklab, var(--accent) ${Math.round(t * 100)}%, var(--background))`, color: t > 0.72 ? "var(--ink)" : "var(--foreground)", opacity: on ? 1 : 0.22 }}>{(v * 100).toFixed(v < 0.0095 ? 1 : 0)}%</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rounded-lg bg-background p-4">
        <h3 className="font-display font-bold">Try your own scenario</h3>
        <p className="mt-1 text-sm text-foreground-muted">Think a key striker is out? Change the goals each side should expect and see what follows.</p>
        {([[homeName, h, setH, lh], [awayName, a, setA, la]] as const).map(([n, v, set, orig]) => (
          <label key={n} className="mt-4 block text-sm font-semibold">
            <span className="flex justify-between"><span>{n}</span><span className="font-mono">{v.toFixed(2)} goals</span></span>
            <input type="range" min={0.2} max={4} step={0.05} value={v} onChange={(e) => set(+e.target.value)} className="mt-1 w-full" aria-label={`${n} expected goals`} />
            <span className="text-xs font-normal text-foreground-muted">Model says {orig.toFixed(2)}</span>
          </label>
        ))}
        <div className="mt-4 border-t border-panel-border pt-3 text-sm" aria-live="polite">
          <p className="font-semibold">{changed ? "Your scenario, not a prediction" : "The model's numbers"}</p>
          <p className="mt-1 font-mono">{pct(o[0])} home, {pct(o[1])} draw, {pct(o[2])} away</p>
          <p className="font-mono">Likeliest score {k.scorelines[0].h}–{k.scorelines[0].a} ({pct(k.scorelines[0].p)})</p>
          {changed && <button type="button" className="btn mt-3" onClick={() => { setH(lh); setA(la); }}>Back to the model</button>}
        </div>
      </div>
    </div>
  );
}
