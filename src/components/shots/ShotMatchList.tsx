"use client";

import Link from "@/components/layout/Link";
import { useMemo, useState } from "react";
import type { EventMatch } from "@/lib/platform/queries";
import { fullDate, num } from "@/lib/format";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function ShotMatchList({ matches }: { matches: EventMatch[] }) {
  const [comp, setComp] = useState(""), [q, setQ] = useState(""), [shown, setShown] = useState(40);
  const comps = useMemo(() => [...new Set(matches.map((m) => m.comp))], [matches]);
  const list = matches.filter((m) => (!comp || m.comp === comp) && fold(q).split(/\s+/).every((w) => fold(`${m.home} ${m.away}`).includes(w)));
  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
        <input type="search" className="field" aria-label="Find a team" placeholder="Find a team" value={q} onChange={(e) => { setQ(e.target.value); setShown(40); }} />
        <select className="field" aria-label="Competition" value={comp} onChange={(e) => { setComp(e.target.value); setShown(40); }}><option value="">All competitions</option>{comps.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <p className="mb-2 mt-4 text-sm text-foreground-muted" aria-live="polite">{num(list.length)} matches</p>
      {list.length === 0 ? <div className="panel p-6 text-sm text-foreground-muted">No matches found. Try another team or competition.</div> : (
        <ul className="overflow-hidden rounded-lg border border-panel-border bg-panel">
          {list.slice(0, shown).map((m) => <li key={m.id} className="border-b border-panel-border last:border-b-0"><Link href={`/shots/${m.id}`} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2.5 text-sm hover:bg-panel-hover sm:grid-cols-[11rem_1fr_auto_1fr_7rem]"><span className="col-span-3 text-xs text-foreground-muted sm:col-span-1">{m.comp}<br className="hidden sm:block" /> {fullDate(m.date)}</span><span className="truncate text-right font-semibold">{m.home}</span><span className="font-mono font-bold">{m.hg}–{m.ag}</span><span className="truncate font-semibold">{m.away}</span><span className="col-span-3 text-center font-mono text-xs text-foreground-muted sm:col-span-1 sm:text-right">xG {m.xh.toFixed(1)}–{m.xa.toFixed(1)}</span></Link></li>)}
        </ul>
      )}
      {shown < list.length && <button type="button" className="btn mt-4 w-full" onClick={() => setShown(shown + 80)}>Show more</button>}
    </div>
  );
}
