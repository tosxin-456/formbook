"use client";

import { Search, Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { versusHref } from "@/lib/paths";
import { answerTeams, type TeamEntry, type TeamHit } from "@/lib/platform/teamMatch";
import { Crest } from "@/components/layout/Crest";

interface Answer { teams: TeamHit[]; pairs: { home: TeamHit; away: TeamHit; meetings: number | null }[] }

let clubs: Promise<TeamEntry[]> | null = null;
const get = async <T,>(url: string): Promise<T> => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json() as Promise<T>; };
/** The club list is fetched once, then every search happens here. */
async function answer(q: string): Promise<Answer> {
  clubs ??= get<TeamEntry[]>("/api/teams").catch((e) => { clubs = null; throw e; });
  const { teams, pairs } = answerTeams(await clubs, q), met = new Map(await Promise.all([...new Set(pairs.map((p) => p.home.id))].map(async (id) => [id, await get<Record<number, number>>(`/api/teams/${id}/met`).catch(() => null)] as const)));
  return { teams, pairs: pairs.map((p) => { const m = met.get(p.home.id); return { ...p, meetings: m ? m[p.away.id] ?? 0 : null }; }) };
}

/** One box for any two teams. Type both, or pick the first and it asks for the second. */
export function DuelSearch({ start = "", autoFocus = false }: { start?: string; autoFocus?: boolean }) {
  const router = useRouter(), id = useId(), box = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(start), [found, setFound] = useState<{ q: string; a: Answer } | null>(null), [open, setOpen] = useState(false), [at, setAt] = useState(0), [failed, setFailed] = useState(false);
  const text = q.trim(), fresh = found?.q === text ? found.a : null;
  useEffect(() => {
    if (text.length < 2) return;
    const stop = new AbortController(), wait = setTimeout(async () => {
      try { const a = await answer(text); if (stop.signal.aborted) return; setFound({ q: text, a }); setAt(0); setFailed(false); }
      catch { if (!stop.signal.aborted) setFailed(true); }
    }, 160);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [text]);
  const options = fresh ? [...fresh.pairs.map((p) => ({ kind: "pair" as const, key: `${p.home.id}-${p.away.id}`, ...p })), ...fresh.teams.map((t) => ({ kind: "team" as const, key: String(t.id), team: t }))] : [];
  const choose = (o: (typeof options)[number] | undefined) => {
    // Enter pressed before the suggestions came back: work out who was meant, then go.
    if (!o) { if (text.length >= 2) answer(text).then(({ pairs: [p] }) => { if (p) { setOpen(false); router.push(versusHref(p.home.id, p.away.id)); } }).catch(() => setFailed(true)); return; }
    if (o.kind === "pair") { setOpen(false); router.push(versusHref(o.home.id, o.away.id)); return; }
    setQ(`${o.team.name} v `); box.current?.focus();
  };
  const show = open && text.length >= 2;
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); choose(options[at]); }} className="flex items-center gap-2 rounded-2xl border border-panel-border bg-panel p-1.5 focus-within:border-flood focus-within:ring-2 focus-within:ring-flood/40">
        <Search size={22} className="ml-3 shrink-0 text-flood" aria-hidden="true" />
        <input ref={box} type="text" value={q} autoFocus={autoFocus} role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-activedescendant={show && options[at] ? `${id}-${at}` : undefined} aria-label="Search any two teams" autoComplete="off" placeholder="Arsenal v Barcelona"
          className="min-h-12 min-w-0 flex-1 bg-transparent px-1 text-base !outline-none placeholder:text-foreground-muted sm:text-lg"
          onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); else if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setOpen(true); setAt((at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length); } }} />
        <button type="submit" className="btn min-h-12 rounded-xl border-flood bg-flood text-ink"><Swords size={18} aria-hidden="true" /><span className="hidden sm:inline">Face off</span><span className="sr-only sm:hidden">Face off</span></button>
      </form>
      {show && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-panel-border bg-night shadow-2xl">
          <ul id={`${id}-list`} role="listbox" aria-label="Teams" className="max-h-96 overflow-y-auto p-1.5">
            {options.map((o, i) => (
              <li key={o.key} id={`${id}-${i}`} role="option" aria-selected={at === i} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); choose(o); }} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${at === i ? "bg-panel-hover" : ""}`}>
                {o.kind === "pair" ? (<>
                  <span className="flex -space-x-2"><Crest name={o.home.name} src={o.home.crest} size={30} /><Crest name={o.away.name} src={o.away.crest} size={30} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.home.name} v {o.away.name}</span><span className="block truncate text-xs text-foreground-muted">{o.home.country === o.away.country ? o.home.country : `${o.home.country} and ${o.away.country}`}</span></span>
                  {o.meetings != null && <span className="shrink-0 text-xs text-foreground-muted">{o.meetings === 0 ? "Never met" : o.meetings === 1 ? "1 meeting" : `${o.meetings} meetings`}</span>}
                </>) : (<><Crest name={o.team.name} src={o.team.crest} size={30} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.team.name}</span><span className="block text-xs text-foreground-muted">{o.team.country}</span></span></>)}
              </li>
            ))}
          </ul>
          {fresh && !options.length && <p className="px-4 pb-4 text-sm text-foreground-muted">{/\s(v|vs|versus)\s/i.test(text) ? "No club fits one of those names. Check the spelling, or try a shorter name." : "No club by that name. Try a shorter spelling."}</p>}
          {!fresh && !failed && <p className="px-4 pb-4 pt-2 text-sm text-foreground-muted" role="status">Looking for those clubs…</p>}
          {failed && !fresh && <p className="px-4 pb-4 text-sm text-foreground-muted">The search didn&apos;t answer. Try again in a moment.</p>}
          {fresh && !fresh.pairs.length && options.length > 0 && <p className="border-t border-panel-border px-4 py-2.5 text-xs text-foreground-muted">Pick a team, then type who they play.</p>}
        </div>
      )}
    </div>
  );
}
