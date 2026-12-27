"use client";

import { Footprints, Goal, Hand, Hexagon, ShieldHalf, SlidersHorizontal, Sparkles, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { GROUPS, METRICS, POSITION_NAMES, rate, showRate, type Compared, type Metric, type MetricGroup } from "@/lib/platform/playerMetrics";
import { num } from "@/lib/format";

// Checked for colour-blind separation on the panel colour. The numbered badge repeats the identity everywhere.
export const TONES = ["#3d9bf0", "#d98a1f", "#d13f8f", "#3fae6a"];
const ICONS: Record<MetricGroup, LucideIcon> = { Scoring: Goal, Creating: Sparkles, "On the ball": Footprints, "Winning it back": ShieldHalf, Goalkeeping: Hand };

export function Badge({ i, small = false }: { i: number; small?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink ${small ? "h-5 w-5 text-xs" : "h-7 w-7 text-sm"}`} style={{ background: TONES[i] }}>{i + 1}</span>;
}

type Mode = "rate" | "total";
const valueOf = (p: Compared, m: Metric, mode: Mode) => (mode === "rate" || m.per === "passes" ? rate(p.row, m) : p.row.stats[m.stat] ?? null);
const show = (v: number, m: Metric, mode: Mode) => (mode === "rate" || m.per === "passes" ? showRate(v, m) : num(Math.round(v * 10) / 10));

export function CompareCharts({ picked }: { picked: Compared[] }) {
  const [mode, setMode] = useState<Mode>(picked.some((p) => p.row.minutes == null) ? "total" : "rate"), [focus, setFocus] = useState<number | null>(null);
  const ranked = picked.map((p, i) => ({ p, i })).filter(({ p }) => p.basis);
  const axes = METRICS.filter((m) => m.id !== "npGoals" && ranked.length > 0 && ranked.every(({ p }) => p.percentiles[m.id] != null));
  const groups = GROUPS.map((g) => ({ g, rows: METRICS.filter((m) => m.group === g).map((m) => ({ m, v: picked.map((p) => valueOf(p, m, mode)) })).filter((r) => r.v.some((v) => v != null)) })).filter((x) => x.rows.length);
  return (
    <div className="space-y-5">
      {axes.length >= 3 && (
        <section className="panel p-5 sm:p-6">
          <h2 className="flex items-center gap-3 font-display text-2xl font-bold"><span className="icon-tile"><Hexagon size={19} aria-hidden="true" /></span>Player shape</h2>
          <p className="mt-2 max-w-prose text-sm text-foreground-muted">Further out is better. The edge means better than everyone else in the same position; halfway is average.</p>
          <div className="mt-4 grid items-center gap-6 lg:grid-cols-[1.15fr_1fr]">
            <Radar axes={axes} players={ranked} focus={focus} />
            <div className="space-y-2">
              {ranked.map(({ p, i }) => (
                <button type="button" key={p.row.key} aria-pressed={focus === i} onClick={() => setFocus(focus === i ? null : i)} onMouseEnter={() => setFocus(i)} onMouseLeave={() => setFocus(null)} className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors ${focus === i ? "bg-background-elevated" : "hover:bg-panel-hover"}`}>
                  <Badge i={i} /><span className="min-w-0 text-sm"><span className="block font-semibold">{p.row.name}</span><span className="block text-xs text-foreground-muted">Ranked against {p.basis}</span></span>
                </button>
              ))}
              {ranked.length < picked.length && <p className="px-3 text-sm text-foreground-muted">Not drawn: {picked.filter((p) => !p.basis).map((p) => p.row.name).join(", ")}. There isn&apos;t enough data to rank them fairly.</p>}
            </div>
          </div>
        </section>
      )}

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-3 font-display text-2xl font-bold"><span className="icon-tile"><SlidersHorizontal size={19} aria-hidden="true" /></span>{picked.length === 2 ? "Head to head" : "Number by number"}</h2>
          <div className="flex gap-1.5" role="group" aria-label="Show"><button type="button" className="btn" aria-pressed={mode === "rate"} onClick={() => setMode("rate")}>Per 90 minutes</button><button type="button" className="btn" aria-pressed={mode === "total"} onClick={() => setMode("total")}>Season total</button></div>
        </div>
        <div className="sticky top-14 z-10 -mx-2 mt-4 flex flex-wrap justify-between gap-x-5 gap-y-1 bg-panel px-2 py-2 text-sm lg:top-0">{picked.map((p, i) => <span key={p.row.key} className={`flex items-center gap-2 font-semibold ${picked.length === 2 && i === 1 ? "flex-row-reverse" : ""}`}><Badge i={i} small />{p.row.name}</span>)}</div>
        <div className="space-y-7">
          {groups.map(({ g, rows }) => { const Icon = ICONS[g]; return (
            <div key={g} role="group" aria-label={g}>
              <h3 className={`mt-4 flex items-center gap-2 font-display text-lg font-bold ${picked.length === 2 ? "justify-center" : ""}`}><Icon size={18} className="text-flood" aria-hidden="true" />{g}</h3>
              <ul className="mt-2">{rows.map(({ m, v }) => (picked.length === 2 ? <Duel key={m.id} m={m} v={v} mode={mode} picked={picked} /> : <Bars key={m.id} m={m} v={v} mode={mode} picked={picked} />))}</ul>
            </div>
          ); })}
        </div>
      </section>
    </div>
  );
}

/** Two players: bars grow outwards from the middle, so the longer side is the better one. */
function Duel({ m, v, mode, picked }: { m: Metric; v: (number | null)[]; mode: Mode; picked: Compared[] }) {
  const top = Math.max(...v.map((x) => x ?? 0)) || 1, both = v.every((x) => x != null);
  const side = (i: 0 | 1) => {
    const x = v[i], win = both && x! > v[1 - i]!;
    return (
      <span className={`flex items-center gap-3 ${i ? "" : "flex-row-reverse"}`}>
        <span className={`flex h-3.5 flex-1 rounded-full bg-background ${i ? "" : "justify-end"}`}><span className="h-full rounded-full transition-[width] duration-300" style={{ width: `${((x ?? 0) / top) * 100}%`, background: TONES[i], opacity: win || !both ? 1 : 0.5 }} /></span>
        <span className={`w-14 font-mono ${i ? "text-right" : ""} ${x == null ? "text-xs leading-tight text-foreground-muted" : win ? "text-lg font-extrabold" : "text-lg text-foreground-muted"}`}><span className="sr-only">{picked[i].row.name}: </span>{x == null ? "Not recorded" : show(x, m, mode)}</span>
      </span>
    );
  };
  return <li className="grid grid-cols-2 gap-x-1.5 gap-y-1 py-2.5"><span className="col-span-2 text-center text-sm font-semibold" title={m.help}>{m.label}<span className="block text-xs font-normal text-foreground-muted">{m.help}</span></span>{side(0)}{side(1)}</li>;
}

function Bars({ m, v, mode, picked }: { m: Metric; v: (number | null)[]; mode: Mode; picked: Compared[] }) {
  const known = v.filter((x): x is number => x != null), top = Math.max(...known, 0) || 1;
  return (
    <li className="grid gap-x-6 gap-y-2 border-t border-panel-border py-3 sm:grid-cols-[12rem_1fr]">
      <span className="text-sm font-semibold">{m.label}<span className="block text-xs font-normal text-foreground-muted">{m.help}</span></span>
      <span className="space-y-1.5">{v.map((x, i) => (
        <span key={picked[i].row.key} className="flex items-center gap-2.5"><Badge i={i} small /><span className="h-3 flex-1 rounded-full bg-background"><span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${((x ?? 0) / top) * 100}%`, background: TONES[i] }} /></span><span className={`w-24 text-right font-mono ${x == null ? "text-xs text-foreground-muted" : known.length > 1 && x === top ? "font-extrabold" : ""}`}><span className="sr-only">{picked[i].row.name}: </span>{x == null ? "Not recorded" : show(x, m, mode)}{mode === "rate" && picked[i].percentiles[m.id] != null && <span className="ml-1.5 text-xs font-normal text-foreground-muted" title={`Better than ${picked[i].percentiles[m.id]}% of ${picked[i].row.position ? POSITION_NAMES[picked[i].row.position!].toLowerCase() : "player"}s`}>{picked[i].percentiles[m.id]}%</span>}</span></span>
      ))}</span>
    </li>
  );
}

const W = 460, H = 400, C = [W / 2, H / 2] as const, RAD = 142;
function Radar({ axes, players, focus }: { axes: Metric[]; players: { p: Compared; i: number }[]; focus: number | null }) {
  const [hot, setHot] = useState<number | null>(null);
  const at = (k: number, pc: number) => { const a = (k / axes.length) * 2 * Math.PI - Math.PI / 2, r = (pc / 100) * RAD; return [+(C[0] + Math.cos(a) * r).toFixed(2), +(C[1] + Math.sin(a) * r).toFixed(2)] as const; }; // Rounded so server and browser agree.
  const ring = (pc: number) => axes.map((_, k) => at(k, pc).join(",")).join(" ");
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-xl" role="img" aria-label={players.map(({ p }) => `${p.row.name}: ${axes.map((m) => `${m.label} better than ${p.percentiles[m.id]}%`).join(", ")}`).join(". ")}>
        {[100, 75, 50, 25].map((pc) => <polygon key={pc} points={ring(pc)} fill={pc === 100 ? "var(--background)" : "none"} stroke={pc === 50 ? "var(--foreground-muted)" : "var(--panel-border)"} strokeDasharray={pc === 50 ? "3 4" : undefined} />)}
        {axes.map((m, k) => { const [x, y] = at(k, 100); return <line key={m.id} x1={C[0]} y1={C[1]} x2={x} y2={y} stroke={hot === k ? "var(--foreground)" : "var(--panel-border)"} />; })}
        {players.map(({ p, i }) => (
          <g key={p.row.key} style={{ opacity: focus == null || focus === i ? 1 : 0.18, transition: "opacity 150ms" }}>
            <polygon points={axes.map((m, k) => at(k, p.percentiles[m.id]).join(",")).join(" ")} fill={TONES[i]} fillOpacity={players.length > 2 ? 0.1 : 0.22} stroke={TONES[i]} strokeWidth="2.5" strokeLinejoin="round" />
            {axes.map((m, k) => { const [x, y] = at(k, p.percentiles[m.id]); return <circle key={m.id} cx={x} cy={y} r={hot === k ? 6 : 4.5} fill={TONES[i]} stroke="var(--panel)" strokeWidth="2" />; })}
          </g>
        ))}
        {axes.map((m, k) => { const [x, y] = at(k, 114), side = Math.abs(x - C[0]) < 20 ? "middle" : x > C[0] ? "start" : "end"; return (
          <g key={m.id} onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} onClick={() => setHot(hot === k ? null : k)} className="cursor-pointer"><circle cx={x} cy={y} r="24" fill="transparent" /><text x={x} y={y + 4} textAnchor={side} fontSize="14" fontWeight="600" fill="var(--foreground)">{m.short}</text></g>
        ); })}
      </svg>
      <p className="min-h-12 text-center text-sm" aria-live="polite">{hot == null ? <span className="text-foreground-muted">Point at or tap a label for the numbers.</span> : <><b>{axes[hot].label}.</b> {players.map(({ p }) => `${p.row.name} ${showRate(rate(p.row, axes[hot])!, axes[hot])}, better than ${p.percentiles[axes[hot].id]}%`).join("; ")}</>}</p>
    </div>
  );
}
