"use client";

import { LoaderCircle, Search } from "lucide-react";
import Link from "@/components/layout/Link";
import { useAddress } from "@/components/layout/useAddress";
import { Suspense, useEffect, useState } from "react";
import { reportHref } from "@/lib/paths";
import { fileFor, matchPlayers, type PlayerFile } from "@/lib/platform/scoring/match";
import { Crest, PlayerPhoto } from "@/components/layout/Crest";
import type { Found } from "@/lib/platform/scoring/find";
import { num, ordinal } from "@/lib/format";

interface Answer { q: string; players: Found[]; total: number; held: number; failed?: boolean }
const ageNow = (born: string) => Math.floor((Date.now() - Date.parse(born)) / 31_556_952_000);

/** His place in the lists on the "Top by position" page. */
function Places({ p }: { p: Found }) {
  // The Champions League list comes first, then the fullest record of this season, then whatever else there is.
  const first = p.places.find((l) => l.scope === "overall") ?? p.places.find((l) => l.scope === "fpl") ?? p.places[0], spot = first && p.places.find((l) => l.scope === first.scope && l !== first), rest = p.places.filter((l) => l !== first && l !== spot);
  return <>
    {first ? <Main href={first.href} rank={first.rank} of={first.of} group={first.overall ? first.job.replace(/^All /, "") : first.job.toLowerCase()} value={first.value} by={first.by} where={first.label} also={spot && `${ordinal(spot.rank)} of ${spot.of} in his exact position, ${spot.job.toLowerCase()}`} />
      : <p className="mt-3 text-sm text-foreground-muted">Not in any list. Either he hasn&apos;t played two-thirds of his club&apos;s league games, or nobody counts for free what his position does in his league.</p>}
    {rest.length > 0 && <More n={rest.length}>{rest.map((l) => (
      <li key={l.href}><Link href={l.href} className="flex min-h-11 items-center justify-between gap-4 py-2 text-sm hover:underline"><span><b>{ordinal(l.rank)} of {l.of}</b>{l.overall ? <b> among {l.job.toLowerCase()}</b> : <>, {l.job.toLowerCase()}</>}<span className="block text-xs text-foreground-muted">{l.label}</span></span><span className="max-w-36 shrink-0 text-right font-semibold">{l.value}<span className="block text-xs font-normal text-foreground-muted">{l.by}</span></span></Link></li>))}</More>}
    {p.lines.some((l) => l.score != null) && <Link href={`/players/rankings?player=${encodeURIComponent(p.name)}`} className="link mt-1 inline-flex min-h-11 items-center text-sm">See his scores out of 100</Link>}
  </>;
}
/** The one rank that answers the search. */
function Main({ href, rank, of, group, value, by, where, also }: { href: string; rank: number; of: number; group: string; value: string; by: string; where: string; also?: string }) {
  return <Link href={href} className="mt-3 flex items-center gap-4 rounded-2xl bg-background-elevated p-4 hover:ring-2 hover:ring-flood"><span className="shrink-0 font-display text-4xl text-flood">{ordinal(rank)}</span><span className="min-w-0 text-sm"><b className="block">of {of} {group}</b>{value} {by}{also && <span className="block">{also}</span>}<span className="block text-xs text-foreground-muted">{where}</span></span></Link>;
}
function More({ n, children }: { n: number; children: React.ReactNode }) {
  return <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">{n} more {n === 1 ? "list" : "lists"}</summary><ul className="divide-y divide-panel-border border-t border-panel-border">{children}</ul></details>;
}

const files = new Map<string, Promise<PlayerFile>>();
/** Names are stored in small files by their first two letters, so a search costs the server nothing. */
function load(letters: string): Promise<PlayerFile> {
  const have = files.get(letters);
  if (have) return have;
  // No file means no name starts that way.
  const file = fetch(`/api/players/names/${letters}`).then((r) => { if (r.status === 404) return { held: 0, people: [] }; if (!r.ok) throw new Error(); return r.json() as Promise<PlayerFile>; });
  file.catch(() => files.delete(letters));
  files.set(letters, file);
  return file;
}

/** A link can carry a name to look up. The ready-made page can't know it, so the browser reads it. */
export function PlayerFinder({ lists }: { lists?: boolean }) {
  return <Suspense fallback={<Finder lists={lists} />}><FromAddress lists={lists} /></Suspense>;
}
function FromAddress({ lists }: { lists?: boolean }) {
  const name = useAddress()?.player ?? "";
  return <Finder key={name} start={name} lists={lists} />;
}
function Finder({ start = "", lists = false }: { start?: string; lists?: boolean }) {
  const [q, setQ] = useState(start), [got, setGot] = useState<Answer | null>(null), want = q.trim(), on = want.length >= 2, busy = on && got?.q !== want;
  useEffect(() => {
    if (want.length < 2) return;
    const stop = new AbortController(), timer = setTimeout(async () => {
      try { const file = fileFor(want), { held, people } = file ? await load(file) : { held: 0, people: [] }; if (!stop.signal.aborted) setGot({ q: want, ...matchPlayers(people, want), held }); }
      catch { if (!stop.signal.aborted) setGot({ q: want, players: [], total: 0, held: 0, failed: true }); }
    }, 220);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [want]);
  return (
    <section aria-label="Find a player" className="mb-7">
      <label className="block max-w-xl text-sm font-semibold">Find a player
        <span className="relative mt-1.5 block"><Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-foreground-muted" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name, such as Pedri" className="field w-full !pl-12 text-base" autoComplete="off" />
          {busy && <LoaderCircle size={19} className="absolute right-4 top-1/2 -mt-2.5 animate-spin" aria-label="Searching" />}</span>
      </label>
      <div aria-live="polite">
        {on && got && !got.failed && got.players.length > 0 && <>
          <ul className={`mt-4 grid gap-3 lg:grid-cols-2 ${busy ? "opacity-60" : ""}`}>{got.players.map((p) => (
            <li key={p.id} className="panel p-4">
              <div className="flex items-center gap-3">
                {p.photo ? <PlayerPhoto src={p.photo} name={p.name} size={54} /> : <span className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full bg-background-elevated"><Crest name={p.club?.name ?? p.name} src={p.club?.crest ?? null} size={32} /></span>}
                <div className="min-w-0"><p className="break-words text-lg font-semibold">{p.name}</p><p className="text-sm">{p.position}</p><p className="text-xs text-foreground-muted">{[p.club && (p.club.old && p.club.name !== p.nation ? `Last recorded at ${p.club.name}` : p.club.name), p.nation !== p.club?.name && p.nation, p.born && `aged ${ageNow(p.born)}`].filter(Boolean).join(", ")}</p></div>
              </div>
              {p.record && <p className="mt-3 text-sm">{p.record}.</p>}
              {lists ? <Places p={p} /> : p.lines.length > 0 ? <><Main href={reportHref(p.lines[0].key, p.lines[0].model)} rank={p.lines[0].rank} of={p.lines[0].of} group={`${p.lines[0].job.toLowerCase()}s`} value={p.lines[0].value} by={p.lines[0].score == null ? p.lines[0].by.toLowerCase() : ""} where={p.lines[0].where} />{p.lines.length > 1 && <More n={p.lines.length - 1}>{p.lines.slice(1).map((l) => (
                <li key={l.where + l.model}><Link href={reportHref(l.key, l.model)} className="flex min-h-11 items-center justify-between gap-4 py-2 text-sm hover:underline"><span><b>{ordinal(l.rank)} of {l.of}</b> {l.job.toLowerCase()}s<span className="block text-xs text-foreground-muted">{l.where}</span></span><span className="shrink-0 text-right font-semibold">{l.value}{l.score == null && <span className="block text-xs font-normal text-foreground-muted">{l.by.toLowerCase()}</span>}</span></Link></li>))}</More>}</>
                : <p className="mt-3 text-sm text-foreground-muted">Not ranked. No source we can use counts more than this for him, or he hasn&apos;t played enough.</p>}
            </li>))}</ul>
          <p className="mt-2 text-xs text-foreground-muted">{got.total > got.players.length ? `Showing ${got.players.length} of ${num(got.total)} matches. Add another name to narrow it down. ` : ""}Searched {num(got.held)} players.</p></>}
        {on && got && !busy && !got.failed && !got.players.length && <p className="mt-3 text-sm">Nobody called &quot;{want}&quot; among the players we hold. Check the spelling, or try only the surname.</p>}
        {on && got?.failed && !busy && <p role="alert" className="mt-3 text-sm text-danger">The search didn&apos;t work. Try again.</p>}
      </div>
    </section>
  );
}
