"use client";

import { CalendarDays, ChevronLeft, ChevronRight, LoaderCircle, Search, SearchX, Swords, X } from "lucide-react";
import Link from "@/components/layout/Link";
import { useAddress } from "@/components/layout/useAddress";
import { Fragment, Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { versusHref } from "@/lib/paths";
import type { ResultFilter, ResultPage } from "@/lib/platform/duel";
import { day, longDay, num } from "@/lib/format";
import { Flag } from "@/components/layout/Crest";
import { ResultRow } from "./ResultRow";

const shift = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
type Filters = Pick<ResultFilter, "q" | "country" | "comp" | "season" | "date">;
/** Hundreds of thousands of finished matches, so the server does the searching and sends one page at a time. */
interface Props { first: ResultPage; start: Filters; today: string; comps: { id: string; name: string; country: string }[]; seasons: string[] }
function ResultsBrowserBody({ first, start, today, comps, seasons }: Props) {
  const [f, setF] = useState<Filters>(start), [data, setData] = useState(first), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), latest = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const params = (x: Filters) => new URLSearchParams(Object.entries(x).filter(([, v]) => v) as [string, string][]);
  const load = async (x: Filters, page = 0) => {
    const mine = ++latest.current;
    setBusy(true);
    try {
      const p = params(x); p.set("page", String(page));
      const r = await fetch(`/api/results?${p}`);
      if (!r.ok) throw new Error();
      const next = (await r.json()) as ResultPage;
      if (mine !== latest.current) return;
      setData((d) => (page ? { ...next, rows: [...d.rows, ...next.rows] } : next)); setFailed(false);
    } catch { if (mine === latest.current) setFailed(true); }
    if (mine === latest.current) setBusy(false);
  };
  const update = (x: Partial<Filters>) => {
    const next = { ...f, ...x }, p = params(next);
    setF(next); window.history.replaceState(null, "", `/fixtures/past${p.size ? `?${p}` : ""}`);
    clearTimeout(timer.current); timer.current = setTimeout(() => load(next), "q" in x ? 250 : 0);
  };
  // The page arrives with the latest results. A shared address may ask for something else.
  const opening = useEffectEvent(() => { if (params(start).size) void load(start); });
  useEffect(() => { timer.current = setTimeout(() => opening(), 0); return () => clearTimeout(timer.current); }, []);
  const countries = [...new Set(comps.map((c) => c.country))].sort(), filtered = !!(f.q || f.country || f.comp || f.season || f.date), pair = data.pair;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn" aria-pressed={!f.date} onClick={() => update({ date: undefined })}><CalendarDays size={16} aria-hidden="true" />Any day</button>
        <span className="flex items-center gap-1">
          <button type="button" className="btn !px-2.5" aria-label="Day before" onClick={() => update({ date: shift(f.date ?? shift(today, 1), -1), season: undefined })}><ChevronLeft size={18} aria-hidden="true" /></button>
          <input type="date" className="field" aria-label="Pick a date" min="1955-09-04" max={today} value={f.date ?? ""} onChange={(e) => update({ date: e.target.value || undefined, season: undefined })} />
          <button type="button" className="btn !px-2.5" aria-label="Day after" disabled={!f.date || f.date >= today} onClick={() => update({ date: shift(f.date!, 1), season: undefined })}><ChevronRight size={18} aria-hidden="true" /></button>
        </span>
      </div>
      <div className="scrollbar-thin mb-3 flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Last two weeks">{Array.from({ length: 14 }, (_, i) => shift(today, -i)).map((d, i) => <button key={d} type="button" className="btn shrink-0" aria-pressed={f.date === d} onClick={() => update({ date: d, season: undefined })}>{i === 0 ? "Today" : i === 1 ? "Yesterday" : day(d)}</button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.2fr_1fr]">
        <span className="relative"><Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground-muted" /><input type="search" className="field w-full !pl-11" aria-label="Find a team or match" placeholder="Arsenal, or Arsenal v Leeds" value={f.q ?? ""} onChange={(e) => update({ q: e.target.value })} /></span>
        <select className="field" aria-label="Country" value={f.country ?? ""} onChange={(e) => update({ country: e.target.value, comp: undefined })}><option value="">All countries</option>{countries.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="field" aria-label="Competition" value={f.comp ?? ""} onChange={(e) => update({ comp: e.target.value })}><option value="">All competitions</option>{comps.filter((c) => !f.country || c.country === f.country).map((c) => <option key={c.id} value={c.id}>{c.name}{f.country ? "" : ` (${c.country})`}</option>)}</select>
        <select className="field" aria-label="Season" value={f.season ?? ""} onChange={(e) => update({ season: e.target.value, date: undefined })}><option value="">All seasons</option>{seasons.map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <div className="mb-3 mt-5 flex min-h-8 flex-wrap items-center gap-3 text-sm text-foreground-muted">
        <p aria-live="polite">{data.total === 1 ? "1 match" : `${num(data.total)} matches`}{pair && ` between ${pair[0].name} and ${pair[1].name}`}{f.date && ` on ${longDay(f.date)} ${f.date.slice(0, 4)}`}</p>
        {filtered && <button type="button" className="link inline-flex min-h-8 items-center gap-1" onClick={() => update({ q: undefined, country: undefined, comp: undefined, season: undefined, date: undefined })}><X size={15} aria-hidden="true" />Clear filters</button>}
        {busy && <LoaderCircle size={17} className="animate-spin" aria-label="Loading" />}
      </div>
      {pair && <Link href={versusHref(pair[0].id, pair[1].id)} className="btn mb-4 w-full border-flood bg-flood text-ink sm:w-auto"><Swords size={17} aria-hidden="true" />Full {pair[0].name} v {pair[1].name} face-off</Link>}
      {failed && <p className="panel mb-3 p-4 text-sm">The results didn&apos;t load. <button type="button" className="link" onClick={() => load(f)}>Try again</button></p>}
      {!data.rows.length && !busy && !failed && <div className="panel flex items-center gap-4 p-6 text-sm text-foreground-muted"><SearchX size={28} className="shrink-0" aria-hidden="true" />{f.date ? <span>No match on record that day with these filters. {data.near?.before && <button type="button" className="link" onClick={() => update({ date: data.near!.before! })}>Go back to {day(data.near.before)}</button>}{data.near?.before && data.near.after && " or "}{data.near?.after && <button type="button" className="link" onClick={() => update({ date: data.near!.after! })}>on to {day(data.near.after)}</button>}</span> : pair ? "These two have no recorded meeting with these filters. The face-off still compares their ratings and players." : "No finished match fits. Try a shorter team name or clear a filter."}</div>}
      <ul className={`space-y-2 transition-opacity ${busy ? "opacity-60" : ""}`}>{data.rows.map((m, i) => (
        <Fragment key={m.id}>
          {f.date && data.rows[i - 1]?.comp !== m.comp && <li><h2 className="mb-1 mt-6 flex items-center gap-2.5 font-display text-lg"><Flag country={m.country} />{m.compName}</h2></li>}
          <ResultRow m={m} showComp={!f.date} />
        </Fragment>
      ))}</ul>
      {data.rows.length < data.total && <button type="button" className="btn mt-5 w-full" disabled={busy} onClick={() => load(f, data.page + 1)}>{f.date ? "Show more" : "Show older matches"}</button>}
    </div>
  );
}

/** The ready-made page can't know what's after the question mark, so the browser reads it. */
export function ResultsBrowser(props: Omit<Props, "start">) {
  return <Suspense fallback={<ResultsBrowserBody {...props} start={{}} />}><ResultsBrowserFromAddress {...props} /></Suspense>;
}
function ResultsBrowserFromAddress(props: Omit<Props, "start">) {
  const start = useAddress();
  return <ResultsBrowserBody key={start ? "asked" : "plain"} {...props} start={start ?? {}} />;
}
