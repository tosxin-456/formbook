"use client";

import { Check, Plus, Search, SearchX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PlayerFilter, PlayerList } from "@/lib/platform/players";
import { METRIC_BY_ID, METRICS, POSITION_NAMES, rate, showRate, type Compared, type PlayerRow, type Position } from "@/lib/platform/playerMetrics";
import { Crest, Flag, PlayerPhoto } from "@/components/layout/Crest";
import { num } from "@/lib/format";
import { Badge } from "./CompareCharts";

export function PlayerPicker({ open, onClose, initial, start, picked, max, onToggle }: { open: boolean; onClose: () => void; initial: PlayerList; start: PlayerFilter; picked: Compared[]; max: number; onToggle: (key: string) => void }) {
  const box = useRef<HTMLDialogElement>(null), fresh = useRef(true);
  const [f, setF] = useState<PlayerFilter>(start), [list, setList] = useState(initial), [state, setState] = useState<"ready" | "loading" | "failed">("ready");

  useEffect(() => { const d = box.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  useEffect(() => {
    if (fresh.current) { fresh.current = false; return; }
    const stop = new AbortController(), timer = setTimeout(async () => {
      setState("loading");
      try {
        const res = await fetch(`/api/players/compare?${new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])}`, { signal: stop.signal });
        if (!res.ok) throw new Error();
        setList(await res.json()); setState("ready");
      } catch { if (!stop.signal.aborted) setState("failed"); }
    }, 180);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [f]);

  const period = list.periods.find((p) => p.id === (f.period ?? list.period)) ?? list.periods[0], metric = METRIC_BY_ID.get(f.sort ?? "goals") ?? METRICS[0], perGame = metric.per === "passes" || f.mode === "rate";
  const value = (r: PlayerRow) => (perGame ? rate(r, metric) : r.stats[metric.stat] ?? null), top = Math.max(...list.rows.map((r) => value(r) ?? 0)) || 1;
  const pill = "btn shrink-0";
  return (
    <dialog ref={box} onClose={onClose} onClick={(e) => e.target === box.current && onClose()} aria-label="Add a player" className="m-0 mt-auto h-[92dvh] max-h-none w-full max-w-none rounded-t-3xl border border-panel-border bg-panel p-0 text-foreground backdrop:bg-ink/75 sm:m-auto sm:h-[86dvh] sm:max-w-2xl sm:rounded-3xl">
      <div className="flex h-full flex-col">
        <div className="space-y-3 border-b border-panel-border p-4 sm:p-5">
          <div className="flex items-center justify-between"><h2 className="font-display text-2xl font-bold">Add a player</h2><button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-background-elevated"><X size={22} aria-hidden="true" /></button></div>
          <span className="relative block"><Search size={19} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground-muted" /><input type="search" autoFocus className="field w-full !pl-11 !text-base" aria-label="Player or club name" placeholder="Player or club name" value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value })} /></span>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-5 sm:px-5" role="group" aria-label="Season or tournament">{list.periods.map((p) => <button key={p.id} type="button" className={pill} aria-pressed={p.id === period.id} onClick={() => setF({ ...f, period: p.id, league: undefined })}>{p.label}</button>)}</div>
          {period.leagues.length > 1 && <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-5 sm:px-5" role="group" aria-label="League"><button type="button" className={pill} aria-pressed={!f.league} onClick={() => setF({ ...f, league: undefined })}>All leagues</button>{period.leagues.map((l) => <button key={l.id} type="button" className={pill} aria-pressed={f.league === l.id} onClick={() => setF({ ...f, league: l.id })}><Flag country={l.country} />{l.name}</button>)}</div>}
          <div className="grid grid-cols-2 gap-2">
            <select className="field" aria-label="Position" value={f.position ?? ""} onChange={(e) => setF({ ...f, position: e.target.value })}><option value="">All positions</option>{(Object.keys(POSITION_NAMES) as Position[]).map((p) => <option key={p} value={p}>{POSITION_NAMES[p]}s</option>)}</select>
            <select className="field" aria-label="Sort by" value={metric.id} onChange={(e) => setF({ ...f, sort: e.target.value })}>{METRICS.map((m) => <option key={m.id} value={m.id}>Most {m.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}</option>)}</select>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-3">
          {state === "failed" && <p role="alert" className="p-4 text-sm text-danger">The list didn&apos;t load. Change a filter to try again.</p>}
          {list.rows.length === 0 && (
            <div className="flex flex-col items-center gap-3 p-8 text-center text-foreground-muted"><SearchX size={32} aria-hidden="true" />
              {list.elsewhere.length > 0 ? <><p>Not in {period.label}, but found in:</p><div className="flex flex-wrap justify-center gap-2">{list.elsewhere.map((p) => <button key={p.id} type="button" className="btn text-foreground" onClick={() => setF({ ...f, period: p.id, league: undefined, position: undefined })}>{p.label}</button>)}</div></> : <p>Nobody fits. Clear a filter, or check the spelling.</p>}
            </div>
          )}
          <ul className={`transition-opacity ${state === "loading" ? "opacity-60" : ""}`}>
            {list.rows.map((r) => { const at = picked.findIndex((p) => p.row.key === r.key), v = value(r); return (
              <li key={r.key}><button type="button" aria-pressed={at >= 0} disabled={at < 0 && picked.length >= max} onClick={() => onToggle(r.key)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors disabled:opacity-45 sm:px-3 ${at >= 0 ? "bg-background-elevated" : "hover:bg-panel-hover"}`}>
                {r.photo ? <PlayerPhoto src={r.photo} name={r.name} size={46} /> : <Crest name={r.team} src={r.crest} size={42} />}
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.name}</span><span className="flex items-center gap-1.5 text-xs text-foreground-muted"><Flag country={r.country} size={14} /><span className="truncate">{r.team}{r.position && `, ${POSITION_NAMES[r.position].toLowerCase()}`}</span></span></span>
                <span className="w-24 shrink-0 text-right"><span className={v == null ? "text-xs text-foreground-muted" : "font-display text-lg font-bold"}>{v == null ? "Not recorded" : perGame ? showRate(v, metric) : num(Math.round(v * 10) / 10)}</span><span className="mt-1 block h-1 rounded-full bg-background" aria-hidden="true"><span className="block h-full rounded-full bg-accent" style={{ width: `${((v ?? 0) / top) * 100}%` }} /></span></span>
                {at >= 0 ? <Badge i={at} /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-background-elevated"><Plus size={16} aria-hidden="true" /></span>}
              </button></li>
            ); })}
          </ul>
          {list.total > list.rows.length && <p className="p-3 text-center text-xs text-foreground-muted">Showing {list.rows.length} of {num(list.total)}. Search to find anyone else.</p>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-panel-border p-4"><span className="text-sm text-foreground-muted" aria-live="polite">{picked.length} of {max} picked</span><button type="button" className="btn border-flood bg-flood text-ink" onClick={onClose}><Check size={17} aria-hidden="true" />{picked.length > 1 ? "Compare" : "Done"}</button></div>
      </div>
    </dialog>
  );
}
