"use client";

import { ChartScatter, Plus, X as Close } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { METRIC_BY_ID, METRICS, POSITION_NAMES, showRate, type Compared, type MapPoint, type Period, type PlayerMap as MapData, type Position } from "@/lib/platform/playerMetrics";
import { useContainerWidth } from "@/components/charts/useContainerWidth";
import { niceTicks } from "@/components/charts/theme";
import { num } from "@/lib/format";
import { TONES } from "./CompareCharts";

const QUESTIONS = [["xg", "goals", "Who finishes best?"], ["xa", "assists", "Who creates most?"], ["shots", "xg", "Who gets good shots?"], ["dribbles", "keyPasses", "Who makes things happen?"], ["tackles", "interceptions", "Who wins it back?"]] as const;
const PAD = { l: 46, r: 18, t: 18, b: 42 };

/** Every player as a dot. Pointing names them; choosing one adds them to the comparison. */
export function PlayerMap({ initial, periods, picked, full, onToggle }: { initial: MapData; periods: Period[]; picked: Compared[]; full: boolean; onToggle: (key: string) => void }) {
  const [f, setF] = useState({ period: initial.period, position: "", x: "xg", y: "goals" }), [data, setData] = useState(initial), [state, setState] = useState<"ready" | "loading" | "failed">("ready"), [hot, setHot] = useState<string | null>(null);
  const [ref, width] = useContainerWidth<HTMLDivElement>(), fresh = useRef(true);
  // Follow the comparison: when its first player comes from another season, show that season.
  const lead = picked[0]?.period, [seen, setSeen] = useState(lead);
  if (lead !== seen) { setSeen(lead); if (lead && lead !== f.period) setF({ ...f, period: lead }); }
  useEffect(() => {
    if (fresh.current) { fresh.current = false; return; }
    const stop = new AbortController();
    (async () => {
      setState("loading");
      try { const res = await fetch(`/api/players/compare?map=1&${new URLSearchParams(f)}`, { signal: stop.signal }); if (!res.ok) throw new Error(); setData(await res.json()); setHot(null); setState("ready"); } catch { if (!stop.signal.aborted) setState("failed"); }
    })();
    return () => stop.abort();
  }, [f]);

  const across = METRIC_BY_ID.get(f.x)!, up = METRIC_BY_ID.get(f.y)!, height = Math.min(520, Math.max(320, width * 0.6));
  const { tx, ty, px, py } = useMemo(() => {
    const share = (m: typeof across) => m.per === "passes", lo = (k: "x" | "y", m: typeof across) => (share(m) ? Math.min(...data.points.map((p) => p[k]), 0.9) : 0);
    const tx = niceTicks(lo("x", across), Math.max(...data.points.map((p) => p.x), 0.1), 5), ty = niceTicks(lo("y", up), Math.max(...data.points.map((p) => p.y), 0.1), 5);
    return { tx, ty, px: (v: number) => PAD.l + ((v - tx[0]) / (tx.at(-1)! - tx[0])) * (width - PAD.l - PAD.r), py: (v: number) => height - PAD.b - ((v - ty[0]) / (ty.at(-1)! - ty[0])) * (height - PAD.t - PAD.b) };
  }, [data, across, up, width, height]);
  const mine = new Map(picked.map((p, i) => [p.row.key, i])), active = data.points.find((p) => p.key === hot);
  // Name the picks and the leaders, skipping any label that would land on another.
  const labels = useMemo(() => {
    const keep: { p: MapPoint; x: number; y: number }[] = [], order = [...data.points.filter((p) => picked.some((q) => q.row.key === p.key)), ...[...data.points].sort((a, b) => b.y - a.y).slice(0, 6), ...[...data.points].sort((a, b) => b.x - a.x).slice(0, 4)];
    for (const p of order) { const x = px(p.x), y = py(p.y) - 11; if (!keep.some((k) => k.p.key === p.key || (Math.abs(k.x - x) < 95 && Math.abs(k.y - y) < 16))) keep.push({ p, x, y }); }
    return keep;
  }, [data, picked, px, py]);
  const nearest = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best: MapPoint | null = null, d = 26 ** 2; for (const p of data.points) { const q = (px(p.x) - x) ** 2 + (py(p.y) - y) ** 2; if (q < d) { d = q; best = p; } } return best; };

  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="flex items-center gap-3 font-display text-2xl font-bold"><span className="icon-tile"><ChartScatter size={19} aria-hidden="true" /></span>Everyone at once</h2>
      <p className="mt-2 max-w-prose text-sm text-foreground-muted">Each dot is a player, per 90 minutes. Top right is best at both. Choose a dot to add them above.</p>
      <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto" role="group" aria-label="Question">{QUESTIONS.map(([x, y, q]) => <button key={q} type="button" className="btn shrink-0" aria-pressed={f.x === x && f.y === y} onClick={() => setF({ ...f, x, y })}>{q}</button>)}</div>
      <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <select className="field" aria-label="Season or tournament" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })}>{periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        <select className="field" aria-label="Position" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })}><option value="">All positions</option>{(Object.keys(POSITION_NAMES) as Position[]).map((p) => <option key={p} value={p}>{POSITION_NAMES[p]}s</option>)}</select>
        {(["x", "y"] as const).map((k) => <select key={k} className="field" aria-label={k === "x" ? "Across" : "Up"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{METRICS.map((m) => <option key={m.id} value={m.id}>{k === "x" ? "Across: " : "Up: "}{m.label}</option>)}</select>)}
      </div>
      <div ref={ref} className="mt-4">
        {data.points.length === 0 ? <p className="rounded-xl bg-background p-8 text-center text-sm text-foreground-muted">{state === "failed" ? "The chart didn't load. Change a menu to try again." : "This season's data doesn't record one of those. Try 2015-16, which has every measure, or another question."}</p> : width > 0 && (
          <svg width={width} height={height} className={`block touch-pan-y rounded-xl bg-background transition-opacity ${state === "loading" ? "opacity-50" : ""} ${hot ? "cursor-pointer" : ""}`} role="img" aria-label={`${data.points.length} players by ${across.label} and ${up.label}`}
            onPointerMove={(e) => e.pointerType === "mouse" && setHot(nearest(e)?.key ?? null)} onPointerUp={(e) => { const p = nearest(e); if (e.pointerType === "mouse" && p) { if (!full || mine.has(p.key)) onToggle(p.key); } else setHot(p?.key ?? null); }}>
            {tx.map((t) => <g key={t}><line x1={px(t)} x2={px(t)} y1={PAD.t} y2={height - PAD.b} stroke="var(--panel-border)" strokeOpacity="0.6" /><text x={px(t)} y={height - PAD.b + 17} textAnchor="middle" fontSize="12" fill="var(--foreground-muted)">{across.per === "passes" ? showRate(t, across) : +t.toFixed(2)}</text></g>)}
            {ty.map((t) => <g key={t}><line x1={PAD.l} x2={width - PAD.r} y1={py(t)} y2={py(t)} stroke="var(--panel-border)" strokeOpacity="0.6" /><text x={PAD.l - 8} y={py(t) + 4} textAnchor="end" fontSize="12" fill="var(--foreground-muted)">{up.per === "passes" ? showRate(t, up) : +t.toFixed(2)}</text></g>)}
            <text x={width - PAD.r} y={height - 7} textAnchor="end" fontSize="13" fontWeight="600" fill="var(--foreground)">{across.label}</text><text x={PAD.l + 8} y={PAD.t + 6} fontSize="13" fontWeight="600" fill="var(--foreground)">{up.label}</text>
            {data.points.map((p) => !mine.has(p.key) && <circle key={p.key} cx={px(p.x)} cy={py(p.y)} r="4" fill="var(--secondary)" fillOpacity="0.42" />)}
            {active && <circle cx={px(active.x)} cy={py(active.y)} r="9" fill="none" stroke="var(--flood)" strokeWidth="2.5" />}
            {data.points.filter((p) => mine.has(p.key)).map((p) => { const i = mine.get(p.key)!; return <g key={p.key}><circle cx={px(p.x)} cy={py(p.y)} r="11" fill={TONES[i]} stroke="var(--background)" strokeWidth="2" /><text x={px(p.x)} y={py(p.y) + 4.5} textAnchor="middle" fontSize="13" fontWeight="800" fill="var(--ink)">{i + 1}</text></g>; })}
            {labels.map(({ p, x, y }) => <text key={p.key} x={Math.min(x, width - 60)} y={mine.has(p.key) ? y - 6 : y} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="var(--foreground)" stroke="var(--background)" strokeWidth="3" paintOrder="stroke">{p.name.length > 18 ? p.name.split(" ").at(-1) : p.name}</text>)}
          </svg>
        )}
      </div>
      <div className="mt-3 flex min-h-14 flex-wrap items-center justify-between gap-3 text-sm" aria-live="polite">
        {active ? (<><span><b>{active.name}</b>, {active.team} ({active.league})<br /><span className="text-foreground-muted">{across.label} {showRate(active.x, across)}, {up.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} {showRate(active.y, up)}</span></span><button type="button" className="btn" disabled={full && !mine.has(active.key)} onClick={() => onToggle(active.key)}>{mine.has(active.key) ? <Close size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{mine.has(active.key) ? "Remove" : full ? "Four picked" : "Add"}</button></>)
          : <span className="text-foreground-muted">{num(data.points.length)} players with {data.minMinutes}+ minutes{data.leftOut > 0 && `. ${num(data.leftOut)} left out for too few minutes or missing numbers`}{picked.some((p) => !data.points.some((q) => q.key === p.row.key)) && ". Some of your picks are from another season, so they aren't on this chart"}.</span>}
      </div>
    </section>
  );
}
