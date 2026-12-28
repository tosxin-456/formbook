"use client";

import { CalendarDays, Goal, Percent, Search, SearchX, Swords, Target, X } from "lucide-react";
import Link from "@/components/layout/Link";
import { useAddress } from "@/components/layout/useAddress";
import { Suspense, useMemo, useState } from "react";
import type { MatchCard, Signal } from "@/lib/platform/queries";
import { Flag } from "@/components/layout/Crest";
import { day, longDay } from "@/lib/format";
import { CouponRow, SIGNALS, type Lens } from "./CouponRow";

const PAGE = 60;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function SignalIcon({ s }: { s: Signal }) { const { icon: Icon } = SIGNALS[s]; return <Icon size={16} aria-hidden="true" />; }

export interface FinderStart { date?: string; country?: string; comp?: string; q?: string; signal?: string }

/** Filters live in the address bar, so a view can be bookmarked or shared. */
interface Props { matches: MatchCard[]; start: FinderStart; scanner?: boolean }
function MatchFinderBody({ matches, start: given, scanner = false }: Props) {
  const start = given.signal && !(given.signal in SIGNALS) ? { ...given, signal: undefined } : given;
  const [f, setF] = useState<FinderStart>({ ...start, signal: scanner ? start.signal ?? "home" : undefined });
  const [lens, setLens] = useState<Lens>(scanner && ["over", "under", "btts"].includes(start.signal ?? "") ? "goals" : "result");
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState<number[]>([]);

  const update = (next: Partial<FinderStart>) => {
    const merged = { ...f, ...next };
    setF(merged);
    setShown(PAGE);
    const q = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  };

  const dates = useMemo(() => [...new Set(matches.map((m) => m.date))].slice(0, 14), [matches]);
  const countries = useMemo(() => [...new Set(matches.map((m) => m.country))].sort(), [matches]);
  const comps = useMemo(() => [...new Map(matches.filter((m) => !f.country || m.country === f.country).map((m) => [m.comp, m])).values()].sort((a, b) => a.tier - b.tier || a.country.localeCompare(b.country)), [matches, f.country]);

  const base = useMemo(() => {
    const words = fold(f.q ?? "").split(/\s+/).filter((w) => w && w !== "v" && w !== "vs");
    return matches.filter((m) => {
      if ((f.date && m.date !== f.date) || (f.country && m.country !== f.country) || (f.comp && m.comp !== f.comp)) return false;
      const text = fold(`${m.home.name} ${m.away.name} ${m.compName}`);
      return words.every((w) => text.includes(w));
    });
  }, [matches, f]);
  const list = useMemo(() => {
    if (!scanner) return base;
    const s = f.signal as Signal;
    const by: Record<Signal, (m: MatchCard) => number> = {
      home: (m) => m.p[0], away: (m) => m.p[2], draw: (m) => m.p[1], over: (m) => m.over25, under: (m) => 1 - m.over25, btts: (m) => m.btts,
      market: (m) => Math.max(...m.p.map((p, i) => Math.abs(p - (m.market?.[i] ?? p)))), uncertain: (m) => m.disagreement + (100 - m.confidence) / 100,
    };
    return base.filter((m) => m.signals.includes(s)).sort((a, b) => by[s](b) - by[s](a));
  }, [base, scanner, f.signal]);

  const visible = list.slice(0, shown);
  const groups: { key: string; head: MatchCard; items: MatchCard[] }[] = [];
  if (scanner) { if (visible.length) groups.push({ key: "all", head: visible[0], items: visible }); }
  else for (const m of visible) {
    const key = `${m.date}|${m.comp}`, g = groups.find((x) => x.key === key);
    if (g) g.items.push(m); else groups.push({ key, head: m, items: [m] });
  }
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 4 ? [...p, id] : p));
  const filtered = !!(f.date || f.country || f.comp || f.q);

  return (
    <div>
      {scanner && (
        <div role="tablist" aria-label="What to look for" className="mb-3 flex flex-wrap gap-2">
          {(Object.keys(SIGNALS) as Signal[]).map((s) => (
            <button key={s} type="button" role="tab" className="btn" aria-selected={f.signal === s} onClick={() => { update({ signal: s }); setLens(["over", "under", "btts"].includes(s) ? "goals" : "result"); }}>
              <SignalIcon s={s} />{SIGNALS[s].label}<span className="font-mono opacity-75">{base.filter((m) => m.signals.includes(s)).length}</span>
            </button>
          ))}
        </div>
      )}
      {scanner && <p className="mb-5 max-w-prose text-sm text-foreground-muted">{SIGNALS[f.signal as Signal].help}</p>}

      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin" role="group" aria-label="Date">
        <button type="button" className="btn shrink-0" aria-pressed={!f.date} onClick={() => update({ date: undefined })}><CalendarDays size={16} aria-hidden="true" />All dates</button>
        {dates.map((d) => <button key={d} type="button" className="btn shrink-0" aria-pressed={f.date === d} onClick={() => update({ date: d })}>{day(d)}</button>)}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
        <span className="relative"><Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground-muted" /><input type="search" className="field w-full !pl-11" aria-label="Find a team or match" placeholder="Find a team or match, e.g. Arsenal v Leeds" value={f.q ?? ""} onChange={(e) => update({ q: e.target.value })} /></span>
        <select className="field" aria-label="Country" value={f.country ?? ""} onChange={(e) => update({ country: e.target.value, comp: undefined })}>
          <option value="">All countries</option>{countries.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="field" aria-label="League" value={f.comp ?? ""} onChange={(e) => update({ comp: e.target.value })}>
          <option value="">All leagues</option>{comps.map((c) => <option key={c.comp} value={c.comp}>{c.compName}</option>)}
        </select>
      </div>

      <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-foreground-muted" aria-live="polite">{list.length === 1 ? "1 match" : `${list.length} matches`}{filtered && <button type="button" className="link ml-3 inline-flex min-h-8 items-center gap-1" onClick={() => update({ date: undefined, country: undefined, comp: undefined, q: undefined })}><X size={15} aria-hidden="true" />Clear filters</button>}</p>
        <div className="flex gap-1" role="group" aria-label="Show">
          {([["result", "Result", Percent], ["goals", "Goals", Goal], ["score", "Score", Target]] as const).map(([k, l, Icon]) => <button key={k} type="button" className="btn" aria-pressed={lens === k} onClick={() => setLens(k)}><Icon size={16} aria-hidden="true" />{l}</button>)}
        </div>
      </div>

      {list.length === 0 && (
        <div className="panel flex items-center gap-4 p-6 text-sm text-foreground-muted"><SearchX size={28} className="shrink-0" aria-hidden="true" />
          {scanner ? "No match meets this bar right now. The bar is set by what held up in testing, so some days are empty." : "No matches fit these filters. Try another date or clear the filters."}
        </div>
      )}
      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.key}>
            {!scanner && (
              <h2 className="mb-2.5 mt-7 flex items-center gap-2.5 font-display text-lg font-bold"><Flag country={g.head.country} />{g.head.compName}<span className="font-sans text-sm font-normal text-foreground-muted">{longDay(g.head.date)}</span></h2>
            )}
            <ul className="space-y-2">
              {g.items.map((m) => (
                <CouponRow key={m.id} m={m} lens={lens} showDay={scanner} showLeague={scanner}
                  action={<label className="flex min-h-10 cursor-pointer items-center gap-1.5 text-xs text-foreground-muted"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={picked.includes(m.id)} disabled={!picked.includes(m.id) && picked.length >= 4} onChange={() => toggle(m.id)} />Compare</label>} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {shown < list.length && <button type="button" className="btn mt-5 w-full" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>}

      {picked.length > 0 && (
        <div className="sticky bottom-24 z-30 mt-6 flex items-center justify-between gap-3 rounded-2xl border border-flood bg-night px-4 py-3 text-sm shadow-2xl lg:bottom-5">
          <span>{picked.length} of 4 selected</span>
          <span className="flex gap-2">
            <button type="button" className="min-h-10 px-3 font-semibold" onClick={() => setPicked([])}>Clear</button>
            {picked.length > 1 ? <Link className="btn border-flood bg-flood text-ink" href={`/compare?ids=${picked.join(",")}`}><Swords size={16} aria-hidden="true" />Compare matches</Link> : <span className="self-center text-foreground-muted">Pick one more to compare</span>}
          </span>
        </div>
      )}
    </div>
  );
}

/** The ready-made page can't know what's after the question mark, so the browser reads it. */
export function MatchFinder(props: Omit<Props, "start">) {
  return <Suspense fallback={<MatchFinderBody {...props} start={{}} />}><MatchFinderFromAddress {...props} /></Suspense>;
}
function MatchFinderFromAddress(props: Omit<Props, "start">) {
  const start = useAddress();
  return <MatchFinderBody key={start ? "asked" : "plain"} {...props} start={start ?? {}} />;
}
