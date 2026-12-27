import { Info, Medal, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Flag } from "@/components/layout/Crest";
import { SetupNotice } from "@/components/match/SetupNotice";
import { Face, PctBar } from "@/components/scoring/Bits";
import { findPlayers } from "@/lib/platform/scoring/find";
import { after } from "next/server";
import { PlayerFinder } from "@/components/scoring/PlayerFinder";
import { Filters } from "@/components/scoring/Filters";
import { num } from "@/lib/format";
import { EXTRA_BOARDS, getEntries, rank, type RankRow } from "@/lib/platform/scoring/data";
import { trustWord } from "@/lib/platform/scoring/engine";
import { BOARDS, MODELS, REPEATS, STAT } from "@/lib/platform/scoring/metrics";

export const metadata: Metadata = { title: "Player rankings | Formbook" };
export const dynamic = "force-dynamic";

/** Questions people really ask, each answered by one of the lists here. */
function questions(): [string, string][] {
  const now = getEntries("fpl"), key = (n: string) => now.find((e) => e.name.endsWith(n))?.key, a = key("Saliba"), b = key("van Dijk") ?? key("Van Dijk");
  return [
    ["Which centre-back does the most defending in the Premier League this season?", "in=fpl&position=CB&by=defActions"], ["Which goalkeeper prevented the most goals at Euro 2024?", "in=SB-EURO%7C2024&position=GK&by=prevented"],
    ["Who were the best left-wingers across four big leagues?", "in=2015-16&position=W&side=LW"], ["Which holding midfielder wins the ball most?", "in=SB-EURO%7C2024&position=DM&by=tacklesWon"], ["Who was the best young player at Euro 2024?", "in=SB-EURO%7C2024&list=young"],
    ...(a && b ? [["Saliba or Van Dijk this season?", `compare:${a},${b}`] as [string, string]] : []),
  ];
}

type Q = Record<string, string | undefined>;
const count = (s: string | undefined) => (s && /^\d{1,4}$/.test(s) ? +s : undefined);
const date = (s: string | undefined) => (s && /^\d{4}-\d\d-\d\d$/.test(s) ? s : undefined);

function Row({ r, i, isScore, mixed, guess }: { r: RankRow; i: number; isScore: boolean; mixed: boolean; guess: boolean }) {
  const { e } = r, m = MODELS.find((x) => x.id === e.model)!, top = [...e.scored.parts].filter((p) => p.score != null);
  return (
    <li className="panel p-4">
      <div className="flex items-center gap-3 sm:gap-4">
        <span className={`w-8 shrink-0 text-center font-display text-2xl ${i < 3 ? "text-flood" : "text-foreground-muted"}`}>{i + 1}</span>
        <Face e={e} size={54} />
        <span className="min-w-0">
          <Link href={`/players/report/${encodeURIComponent(e.key)}?as=${e.model}`} className="block break-words text-base font-semibold hover:underline sm:text-lg">{e.name}</Link>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-foreground-muted">{e.nation && <Flag country={e.nation} size={15} />}<span>{e.clubs.map((c) => c.name).join(", ")}</span>{e.nation && !e.clubs.some((c) => c.name === e.nation) && <span>{e.nation}</span>}<span>{m.name.toLowerCase()}{!e.primary && ", second position"}</span>{e.age != null && <span>aged {e.age}</span>}</span>
        </span>
        <span className="ml-auto shrink-0 text-right"><span className="block font-display text-3xl">{r.text}</span><span className="block text-xs text-foreground-muted">{isScore ? "out of 100" : guess ? "estimated, out of 100" : ""}</span></span>
      </div>
      {r.note && <p className="mt-2 text-sm sm:pl-12">{r.note}</p>}
      {!mixed && isScore && <div className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2 sm:pl-12 xl:grid-cols-3">{top.map((p) => <div key={p.name}><p className="mb-1 flex justify-between gap-2 text-xs"><span>{p.name}</span><span className="text-foreground-muted">{Math.round(p.score!)}</span></p><PctBar pct={p.score} label={p.name} /></div>)}</div>}
      <p className="mt-2.5 text-xs text-foreground-muted sm:pl-12">{num(Math.round(e.minutes))} minutes{guess ? ", estimated from this season's counted figures and his club's strength" : <>, {e.scored.score == null ? "not scored" : `${trustWord(e.scored.trust).toLowerCase()} trust`}, {Math.round(100 * e.scored.completeness)}% of what we look for in this position is recorded</>}</p>
    </li>
  );
}

export default async function RankingsPage({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const d = rank({ pool: q.in, board: q.list, model: q.position, role: q.side, club: q.club, nation: q.nation, minAge: count(q.minAge), maxAge: count(q.maxAge), minMinutes: count(q.min) || undefined, from: date(q.from), to: date(q.to), by: q.by, second: q.second === "1" });
  after(() => { findPlayers("aa"); });
  if (!d) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><h1 className="font-display text-3xl sm:text-4xl">Player rankings</h1><div className="mt-6"><SetupNotice /></div></main>;
  const now = Object.fromEntries(Object.entries({ ...q, in: d.pool.id }).filter(([, v]) => !!v)) as Record<string, string>;
  const to = (change: Record<string, string>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ ...now, ...change })) if (v) p.set(k, v); return `/players/rankings?${p}`; };
  const board = [...EXTRA_BOARDS, ...BOARDS].find((b) => b.id === d.board)!, mixed = d.board !== "score" && !q.position, model = MODELS.find((m) => m.id === d.model)!, isScore = d.board !== "improved" && (d.board !== "score" || d.by === "score"), stat = STAT.get(d.by);
  const unscored = d.board === "score" && d.by !== "score" && !q.by, cross = BOARDS.find((b) => b.id === d.board), spots = MODELS.filter((m) => !cross || cross.models.includes(m.id));
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl sm:text-4xl">Player rankings</h1>
      <p className="mb-5 mt-2 max-w-prose text-foreground-muted">Each position has its own score out of 100, built only from what was counted on the pitch. For this season, see <Link href="/players/best" className="link">Top by position</Link>.</p>
      <div className="grid items-start gap-x-8 lg:grid-cols-2"><PlayerFinder key={q.player} start={q.player} />
      <Filters key={d.pool.id + JSON.stringify(now)} d={{ pools: d.pools.map(({ id, label, kind }) => ({ id, label, kind })), clubs: d.clubs.map(({ id, name }) => ({ id, name })), nations: d.nations, dates: d.dates, least: d.pool.minMinutes, canDate: d.dates != null, now }} /></div>
      <div className="flex flex-wrap gap-x-6"><details><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><Info size={17} aria-hidden="true" />What this list covers</summary><p className="max-w-prose pb-3 text-sm text-foreground-muted">{d.pool.note}</p></details>
      <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Try a question</summary><ul className="flex flex-wrap gap-2">{questions().map(([text, to]) => <li key={text}><Link className="btn text-left" href={to.startsWith("compare:") ? `/players/compare?ids=${encodeURIComponent(to.slice(8))}` : `/players/rankings?${to}`}>{text}</Link></li>)}</ul></details></div>

      <div className="mt-3 grid items-start gap-7 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Lists" className="flex gap-1.5 overflow-x-auto pb-1 lg:sticky lg:top-6 lg:flex-col lg:overflow-visible">
          {[...EXTRA_BOARDS, ...BOARDS].map((b) => <Link key={b.id} href={to({ ...(d.pool.id === "all" && ["improved", "underrated"].includes(b.id) ? { in: d.pools[1].id } : {}), list: b.id === "score" ? "" : b.id, by: "", position: b.id === "score" ? d.model : "" })} scroll={false} aria-current={b.id === d.board ? "page" : undefined} className={`btn shrink-0 lg:justify-start lg:text-left ${b.id === d.board ? "btn-solid" : ""}`}>{b.name}</Link>)}
          <Link href="/players/weights" className="btn shrink-0 lg:mt-3 lg:justify-start"><Scale size={16} aria-hidden="true" />How scores are weighted</Link>
        </nav>
        <section aria-label="Ranking" className="min-w-0">
          <nav aria-label="Position" className="flex flex-wrap gap-1.5">
            {d.board !== "score" && <Link href={to({ position: "", side: "" })} scroll={false} className={`btn ${mixed ? "border-flood text-flood" : ""}`}>All positions</Link>}
            {spots.map((m) => <Link key={m.id} href={to({ position: m.id, side: "", by: "" })} scroll={false} aria-current={!mixed && m.id === d.model ? "page" : undefined} className={`btn ${!mixed && m.id === d.model ? "border-flood text-flood" : ""}`}>{m.plural}</Link>)}
          </nav>
          {!mixed && model.roles.length > 1 && <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Side">{[["", "Both sides"], [model.roles[0], "Left"], [model.roles[1], "Right"]].map(([id, l]) => <Link key={l} href={to({ side: id })} scroll={false} className={`btn ${(q.side ?? "") === id ? "border-flood text-flood" : ""}`}>{l}</Link>)}</div>}
          <h2 className="mt-6 flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Medal size={19} aria-hidden="true" /></span>{d.board === "score" ? model.plural : board.name}</h2>
          <p className="mt-2 max-w-prose text-sm text-foreground-muted">{d.board === "score" ? (isScore ? "A score of 50 is the average player in this position here." : stat ? `${stat.help}${stat.low ? " Lowest first." : ""}` : "") : board.help}</p>
          {d.board === "score" && isScore && REPEATS[d.model] !== undefined && (REPEATS[d.model] == null || REPEATS[d.model]! < 0.3) && <p className="mt-3 max-w-prose rounded-2xl bg-warning/10 p-4 text-sm">{d.model === "GK" ? "Take this list lightly. When we tested it, a goalkeeper's score in the first half of a season said almost nothing about the second half. Saves swing a lot from month to month." : "Too few players spend a season in this position for us to test how well the score holds up, so treat close scores as level."}</p>}
          {unscored && <p className="panel mt-3 max-w-prose p-4 text-sm"><b>No overall score here.</b> {d.pool.source === "fpl" ? "This season's free figures leave out too much of what the position needs, so a score would only look complete." : "Fewer than 15 players qualify, which is too few to rank against each other."} {d.by === "estimate" ? "The list below uses an estimate instead. Our model learnt from 2015-16, when everything was counted, how much each of this season's figures says about a full score." : "The list below is in order of one recorded figure instead."}</p>}
          {d.board === "score" && d.stats.length > 0 && (
            <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">In order of: {d.by === "score" ? "position score" : d.by === "estimate" ? "our estimate" : stat?.name.toLowerCase()}</summary>
              <div className="flex flex-wrap gap-1.5 pt-1">{d.pool.source === "fpl" && <Link href={to({ by: "" })} scroll={false} className={`btn ${d.by === "estimate" ? "border-flood text-flood" : ""}`}>Our estimate</Link>}{!unscored && d.pool.source !== "fpl" && <Link href={to({ by: "" })} scroll={false} className={`btn ${d.by === "score" ? "border-flood text-flood" : ""}`}>Position score</Link>}{d.stats.map((s) => <Link key={s} href={to({ by: s })} scroll={false} className={`btn text-left ${d.by === s ? "border-flood text-flood" : ""}`}>{STAT.get(s)!.name}</Link>)}</div>
            </details>
          )}
          <p className="mb-4 mt-2 text-sm text-foreground-muted">{num(d.total)} {d.total === 1 ? "player" : "players"} with at least {num(d.leastMinutes)} minutes{d.rows.length < d.total && `, first ${d.rows.length} shown`}.{(d.board === "young" || q.minAge || q.maxAge) && ` Ages are known for ${num(d.ages.known)} of ${num(d.ages.of)}; everyone else is left out.`}</p>
          {d.rows.length ? <ol className="space-y-2.5">{d.rows.map((r, i) => <Row key={`${r.e.key}-${r.e.model}`} r={r} i={i} isScore={isScore} mixed={mixed || !!cross} guess={d.by === "estimate"} />)}</ol>
            : <div className="panel p-5 text-sm"><p className="font-semibold">No one to show</p><p className="mt-2 max-w-prose text-foreground-muted">{d.pool.source === "fpl" && d.board !== "score" ? "This list needs figures nobody counts for free this season. Choose a tournament or a whole league season instead." : d.board === "improved" ? "No one here played the same position in an earlier competition we hold." : "Nobody fits all of these filters. Try fewer minutes or clear a filter."}</p></div>}
        </section>
      </div>
      <p className="mt-8 max-w-prose text-xs text-foreground-muted">Event data from StatsBomb, free for research and non-commercial use only. Ages and photos from Wikipedia. Scores describe what a player did, not how talented he is. <Link className="link" href="/data/players">See what each source covers</Link>.</p>
    </main>
  );
}
