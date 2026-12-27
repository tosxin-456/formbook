"use client";

import { useMemo, useState } from "react";
import type { Shot } from "@/lib/platform/queries";
import { pct } from "@/lib/format";

const TONE = { true: "#3d9bf0", false: "#d98a1f" } as const;
const OUTCOME: Record<string, string> = { Saved: "Saved", "Off T": "Off target", Blocked: "Blocked", Goal: "Goal", Post: "Hit the post", Wayward: "Well wide", "Saved Off Target": "Saved", "Saved to Post": "Saved onto the post" };

/** Home shoots right, away shoots left. A circle's area is the chance of scoring; goals are filled in. */
export function ShotMap({ shots, home, away }: { shots: Shot[]; home: string; away: string }) {
  const [side, setSide] = useState<"both" | "home" | "away">("both"), [goals, setGoals] = useState(false), [player, setPlayer] = useState(""), [minute, setMinute] = useState(130), [hot, setHot] = useState<number | null>(null);
  const last = Math.max(90, ...shots.map((s) => s.minute)), until = Math.min(minute, last);
  const players = useMemo(() => { const t = new Map<string, { n: number; xg: number }>(); for (const s of shots) { const x = t.get(s.player) ?? { n: 0, xg: 0 }; x.n++; x.xg += s.xg; t.set(s.player, x); } return [...t].sort((a, b) => b[1].xg - a[1].xg); }, [shots]);
  const on = shots.map((s, i) => ({ s, i })).filter(({ s }) => (side === "both" || s.home === (side === "home")) && (!goals || s.outcome === "Goal") && (!player || s.player === player) && s.minute <= until).sort((a, b) => b.s.xg - a.s.xg);
  const sum = (h: boolean) => on.filter(({ s }) => s.home === h), pick = hot == null ? null : shots[hot];
  const L = { fill: "none", stroke: "#4a4f9c", strokeWidth: 0.35 };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {([["both", "Both teams"], ["home", home], ["away", away]] as const).map(([k, l]) => <button key={k} type="button" className="btn" aria-pressed={side === k} onClick={() => setSide(k)}>{l}</button>)}
        <button type="button" className="btn" aria-pressed={goals} onClick={() => setGoals(!goals)}>Goals only</button>
        <select className="field min-w-48" aria-label="Player" value={player} onChange={(e) => setPlayer(e.target.value)}><option value="">All players</option>{players.map(([n, x]) => <option key={n} value={n}>{n} ({x.n})</option>)}</select>
      </div>
      <label className="mt-3 flex items-center gap-3 text-sm"><span className="w-32 shrink-0">Up to minute {until}</span><input type="range" min={1} max={last} value={until} onChange={(e) => setMinute(+e.target.value)} className="w-full" /></label>
      <svg viewBox="-1 -1 122 82" className="mt-3 w-full rounded-lg" style={{ background: "#20235e" }} role="group" aria-label={`Shot map. ${home} shoot to the right, ${away} to the left.`}>
        <g {...L} strokeWidth={0.5}><rect width="120" height="80" /><path d="M60 0V80M18 18H0V62H18ZM102 18H120V62H102ZM6 30H0V50H6ZM114 30H120V50H114Z" /><circle cx="60" cy="40" r="10" /><path d="M18 32A10 10 0 0 1 18 48M102 32A10 10 0 0 0 102 48" /></g>
        {on.map(({ s, i }) => { const x = s.home ? s.x : 120 - s.x, y = s.home ? s.y : 80 - s.y, goal = s.outcome === "Goal", c = TONE[`${s.home}`]; return (
          <circle key={i} cx={x} cy={y} r={0.7 + Math.sqrt(s.xg) * 3.4} fill={c} fillOpacity={goal ? 1 : 0.28} stroke={goal ? "#fff" : c} strokeWidth={hot === i ? 0.8 : 0.35} tabIndex={0} role="img" aria-label={`${s.player}, minute ${s.minute}, ${OUTCOME[s.outcome] ?? s.outcome}, ${pct(s.xg)} chance`} className="cursor-pointer outline-offset-1" onMouseEnter={() => setHot(i)} onFocus={() => setHot(i)} onClick={() => setHot(i)} />
        ); })}
      </svg>
      <div className="mt-3 min-h-14 rounded-md bg-background px-4 py-2.5 text-sm" aria-live="polite">
        {pick ? <p><b>{pick.player}</b>, {pick.home ? home : away}, minute {pick.minute}. {OUTCOME[pick.outcome] ?? pick.outcome}. Chances like this go in {pick.xg < 0.01 ? "less than 1%" : pct(pick.xg)} of the time.<br /><span className="text-foreground-muted">{pick.play}{pick.body && `, ${pick.body.toLowerCase()}`}</span></p> : <p className="text-foreground-muted">Point at or tap a circle for the shot. Bigger circles were better chances; solid ones went in.</p>}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-6 text-sm">{([true, false] as const).map((h) => <span key={String(h)} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: TONE[`${h}`] }} aria-hidden="true" />{h ? home : away}: {sum(h).length} shots, {sum(h).reduce((t, x) => t + x.s.xg, 0).toFixed(2)} xG</span>)}</p>
    </div>
  );
}
