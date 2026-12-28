"use client";

import { LoaderCircle, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { rankHref } from "@/lib/paths";

export interface FilterData {
  pools: { id: string; label: string; kind: string }[]; clubs: { id: number; name: string }[]; nations: string[]; dates: [string, string] | null; least: number; canDate: boolean;
  now: Record<string, string>;
}
const KINDS: Record<string, string> = { overall: "Overall", tournament: "Tournaments", now: "This season", league: "Whole league seasons" };

export function Filters({ d }: { d: FilterData }) {
  const router = useRouter(), [busy, start] = useTransition(), extra = ["club", "nation", "minAge", "maxAge", "min", "from", "to", "second"], [open, setOpen] = useState(extra.some((k) => d.now[k]));
  const go = (change: Record<string, string>) => {
    const q: Record<string, string> = {};
    // A club or a date only makes sense inside one competition.
    const kept = change.in ? Object.fromEntries(Object.entries(d.now).filter(([k]) => !["club", "nation", "from", "to", "min", "by"].includes(k))) : d.now;
    for (const [k, v] of Object.entries({ ...kept, ...change })) if (v) q[k] = v;
    start(() => router.push(rankHref(q), { scroll: false }));
  };
  const field = "field w-full text-base", label = "block text-sm font-semibold";
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${label} w-full sm:w-auto`}>Competition
          <select className={`${field} mt-1.5 sm:min-w-80`} value={d.now.in} onChange={(e) => go({ in: e.target.value })}>
            {["overall", "tournament", "now", "league"].map((k) => { const l = d.pools.filter((p) => p.kind === k); return l.length ? <optgroup key={k} label={KINDS[k]}>{l.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup> : null; })}
          </select>
        </label>
        <button type="button" className="btn" aria-expanded={open} aria-controls="more-filters" onClick={() => setOpen(!open)}><SlidersHorizontal size={16} aria-hidden="true" />More filters</button>
        {busy && <LoaderCircle size={20} className="mb-3 animate-spin" aria-label="Loading" />}
      </div>
      {open && (
        <form id="more-filters" className="panel mt-3 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go(Object.fromEntries(extra.map((k) => [k, String(f.get(k) ?? "")]))); }}>
          <label className={label}>Club or country team<select name="club" defaultValue={d.now.club ?? ""} className={`${field} mt-1.5`}><option value="">All</option>{d.clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={label}>Nationality<select name="nation" defaultValue={d.now.nation ?? ""} className={`${field} mt-1.5`}><option value="">All</option>{d.nations.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className={label}>Youngest<input name="minAge" type="number" inputMode="numeric" min={15} max={45} defaultValue={d.now.minAge} className={`${field} mt-1.5`} /></label>
          <label className={label}>Oldest<input name="maxAge" type="number" inputMode="numeric" min={15} max={45} defaultValue={d.now.maxAge} className={`${field} mt-1.5`} /></label>
          <label className={label}>Minimum minutes<input name="min" type="number" inputMode="numeric" min={1} max={4000} defaultValue={d.now.min} placeholder={String(d.least)} className={`${field} mt-1.5`} /></label>
          {d.canDate && d.dates && <><label className={label}>From<input name="from" type="date" min={d.dates[0]} max={d.dates[1]} defaultValue={d.now.from} className={`${field} mt-1.5`} /></label><label className={label}>To<input name="to" type="date" min={d.dates[0]} max={d.dates[1]} defaultValue={d.now.to} className={`${field} mt-1.5`} /></label></>}
          <label className="flex min-h-11 items-center gap-2.5 self-end text-sm font-semibold"><input type="checkbox" name="second" value="1" defaultChecked={!!d.now.second} className="h-5 w-5 accent-[var(--flood)]" />Include second positions</label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn btn-solid">Apply</button><button type="button" className="btn" onClick={() => go(Object.fromEntries(extra.map((k) => [k, ""])))}>Clear</button></div>
        </form>
      )}
    </div>
  );
}
