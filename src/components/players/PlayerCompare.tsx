"use client";

import { Check, Link2, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import Link from "@/components/layout/Link";
import { useCallback, useEffect, useState } from "react";
import type { PlayerFilter, PlayerList } from "@/lib/platform/players";
import { METRICS, POSITION_NAMES, rate, type Compared, type MatchUp, type PlayerMap as MapData } from "@/lib/platform/playerMetrics";
import { Crest, PlayerPhoto } from "@/components/layout/Crest";
import { num } from "@/lib/format";
import { Badge, CompareCharts, TONES } from "./CompareCharts";
import { ScoreCompare } from "@/components/scoring/ScoreCompare";
import { PlayerMap } from "./PlayerMap";
import { PlayerPicker } from "./PlayerPicker";

const MAX = 4;

function Face({ row, size }: { row: { photo: string | null; name: string; crest: string | null; team: string }; size: number }) {
  if (row.photo) return <PlayerPhoto src={row.photo} name={row.name} size={size} />;
  // No licensed photo for this player, so their club's badge stands in.
  return <span className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#4a50b5] to-[#23265f]" style={{ width: size, height: size }}><Crest name={row.team} src={row.crest} size={Math.round(size * 0.58)} /></span>;
}

export function PlayerCompare({ list, filter, picked: start, ready, map }: { list: PlayerList; filter: PlayerFilter; picked: Compared[]; ready: MatchUp[]; map: MapData }) {
  const [picked, setPicked] = useState(start), [picking, setPicking] = useState(false), [copied, setCopied] = useState(false), [error, setError] = useState("");
  const ids = picked.map((p) => p.row.key).join(",");

  useEffect(() => { window.history.replaceState(null, "", `${window.location.pathname}${ids ? `?ids=${encodeURIComponent(ids)}` : ""}`); }, [ids]);

  const load = useCallback(async (keys: string[]) => {
    setError("");
    try {
      const res = await fetch(`/api/players/compare?ids=${encodeURIComponent(keys.join(","))}`);
      if (!res.ok) throw new Error();
      return (await res.json() as { players: Compared[] }).players;
    } catch { setError("That player didn't load. Try again."); return []; }
  }, []);
  const remove = useCallback((key: string) => setPicked((now) => now.filter((p) => p.row.key !== key)), []);
  const toggle = useCallback(async (key: string) => {
    if (ids.split(",").includes(key)) return remove(key);
    const got = await load([key]);
    setPicked((now) => (now.length < MAX && !now.some((p) => p.row.key === key) ? [...now, ...got] : now));
  }, [ids, load, remove]);
  const share = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError("Copying is blocked here. Copy the address from the address bar instead."); } };

  return (
    <div className="space-y-8">
      <section aria-label="Your players">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {picked.map((p, i) => <PlayerCard key={p.row.key} p={p} i={i} all={picked} onRemove={() => remove(p.row.key)} />)}
          {picked.length < MAX && Array.from({ length: picked.length < 2 ? 2 - picked.length : 1 }, (_, i) => (
            <li key={`empty-${i}`} className={picked.length === 2 ? "max-lg:col-span-2" : ""}><button type="button" onClick={() => setPicking(true)} className={`flex h-full ${picked.length === 2 ? "min-h-24 max-lg:flex-row lg:min-h-52" : "min-h-52 flex-col"} w-full lg:flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-panel-border font-semibold text-foreground-muted transition-colors hover:border-flood hover:text-foreground`}><span className="flex h-14 w-14 items-center justify-center rounded-full bg-background-elevated"><Plus size={26} aria-hidden="true" /></span>Add a player</button></li>
          ))}
        </ul>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        {picked.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={share}>{copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}{copied ? "Link copied" : "Copy link"}</button>
            <button type="button" className="btn" onClick={() => setPicked([])}><Trash2 size={16} aria-hidden="true" />Start over</button>
          </div>
        )}
      </section>

      {picked.length < 2 && ready.length > 0 && (
        <section>
          <h2 className="font-display text-xl font-bold">Or start with one of these</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((r) => (
              <li key={r.label} className="min-w-0"><button type="button" onClick={async () => { const got = await load(r.players.map((p) => p.key)); if (got.length) { setPicked(got); window.scrollTo({ top: 0, behavior: "smooth" }); } }} className="panel flex w-full items-center gap-4 p-4 text-left transition-colors hover:border-accent hover:bg-panel-hover">
                <span className="flex -space-x-3">{r.players.map((p) => <span key={p.key} className="rounded-full ring-2 ring-panel"><Face row={p} size={46} /></span>)}</span>
                <span className="min-w-0"><span className="block font-semibold">{r.label}</span><span className="block truncate text-xs text-foreground-muted">{r.players.map((p) => p.name).join(", ")}</span></span>
              </button></li>
            ))}
          </ul>
        </section>
      )}

      {picked.length > 0 && <ScoreCompare ids={ids} names={Object.fromEntries(picked.map((p) => [p.row.key, p.row.name]))} />}
      {picked.length > 0 && <CompareCharts picked={picked} />}
      {picked.length > 0 && <Notes picked={picked} />}
      <PlayerMap initial={map} periods={list.periods} picked={picked} full={picked.length >= MAX} onToggle={toggle} />
      <PlayerPicker open={picking} onClose={() => setPicking(false)} initial={list} start={filter} picked={picked} max={MAX} onToggle={toggle} />
    </div>
  );
}

function PlayerCard({ p, i, all, onRemove }: { p: Compared; i: number; all: Compared[]; onRemove: () => void }) {
  const r = p.row, shared = METRICS.filter((m) => all.every((x) => rate(x.row, m) != null)), wins = shared.filter((m) => all.every((x) => x === p || rate(x.row, m)! < rate(r, m)!)).length;
  const best = METRICS.filter((m) => (p.percentiles[m.id] ?? 0) >= 80).sort((a, b) => p.percentiles[b.id] - p.percentiles[a.id]).slice(0, 2);
  return (
    <li className="relative flex flex-col items-center overflow-hidden rounded-2xl border border-panel-border px-3 pb-4 pt-5 text-center" style={{ background: `linear-gradient(180deg, color-mix(in oklab, ${TONES[i]} 48%, var(--panel)), var(--panel) 62%)` }}>
      <span className="absolute left-3 top-3"><Badge i={i} /></span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${r.name}`} className="absolute right-1.5 top-1.5 flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink/40"><X size={18} aria-hidden="true" /></button>
      <Face row={r} size={96} />
      <p className="mt-3 font-display text-2xl font-black">{r.href ? <Link href={r.href} className="hover:underline">{r.name}</Link> : r.name}</p>
      <p className="mt-1 text-sm">{r.team}{r.position && `, ${POSITION_NAMES[r.position].toLowerCase()}`}</p>
      <p className="text-xs text-foreground-muted">{r.league} {r.season}{r.minutes != null && `, ${num(r.minutes)} min`}</p>
      {all.length > 1 && shared.length > 0 && <p className="mt-3 text-sm font-semibold">Ahead on {wins} of {shared.length}</p>}
      {best.length > 0 && <p className="mt-1 text-xs text-foreground-muted">Stands out for {best.map((m) => m.short === "xG" || m.short === "xA" ? m.short : m.label.toLowerCase()).join(" and ")}</p>}
    </li>
  );
}

function Notes({ picked }: { picked: Compared[] }) {
  const names = [...new Set(picked.map((p) => p.row.providerName))];
  const cautions = [
    new Set(picked.map((p) => p.row.comp)).size > 1 && "Leagues differ in standard and these numbers aren't adjusted for it. The same rate means more in a stronger league.",
    names.length > 1 && `The figures come from ${names.join(" and ")}, which count some things differently, expected goals above all.`,
    new Set(picked.map((p) => p.row.season)).size > 1 && "These players are from different seasons.",
    picked.some((p) => (p.row.minutes ?? 9999) < 450) && "Someone here has under 450 minutes, so their rates could be luck.",
    picked.some((p) => p.row.minutes == null) && "Minutes aren't recorded for someone here, so only their totals can be shown.",
  ].filter(Boolean) as string[];
  if (!cautions.length || picked.length < 2) return null;
  return <section className="flex gap-4 rounded-2xl bg-warning/10 p-4 text-sm"><TriangleAlert size={20} className="shrink-0 text-warning" aria-hidden="true" /><div><h2 className="font-semibold">Before you settle the argument</h2><ul className="mt-1 list-disc space-y-1 pl-4 text-foreground-muted">{cautions.map((c) => <li key={c}>{c}</li>)}</ul></div></section>;
}
