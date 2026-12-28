import { ArrowDownWideNarrow, Info, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/layout/Link";
import { bestPlayers, estimateTrust, showStat, SPOTS, STATS, type Ranked, type StatId } from "@/lib/platform/best";
import { ROLE_NAMES, type Role } from "@/lib/platform/squadRoles";
import { ScopePicker } from "@/components/best/ScopePicker";
import { PlayerFinder } from "@/components/scoring/PlayerFinder";
import { notFound } from "next/navigation";
import { bestHref, rankHref, unslug } from "@/lib/paths";
import { Crest, Flag, PlayerPhoto } from "@/components/layout/Crest";
import { SetupNotice } from "@/components/match/SetupNotice";
import { num, ordinal } from "@/lib/format";

export const metadata: Metadata = { title: "Top players by position | Formbook" };
export const dynamic = "force-static";
type Props = { params: Promise<{ view?: string[] }> };
export function generateStaticParams() {
  const d = bestPlayers({});
  return [{ view: [] as string[] }, ...(d?.scopes ?? []).flatMap((s) => SPOTS.map((p) => ({ view: bestHref(s.id, p.id).split("/").slice(3).map(decodeURIComponent) })))];
}

const PLACE: [Role, number, number][] = [["LW", 14, 16], ["ST", 50, 11], ["RW", 86, 16], ["AM", 50, 34], ["CM", 24, 46], ["DM", 72, 52], ["LB", 13, 68], ["CB", 50, 71], ["RB", 87, 70], ["GK", 50, 90]];
const LINES = [["GKP", "Keeper"], ["DEF", "Defence"], ["MID", "Midfield"], ["FWD", "Attack"]] as const;

function Row({ p, i, by, measures, on = false }: { p: Ranked; i: number; by: StatId; measures: StatId[]; on?: boolean }) {
  return (
    <li id={on ? "found" : undefined} className={`panel scroll-mt-28 p-4 ${on ? "ring-2 ring-flood" : ""}`}>
      <div className="flex items-center gap-3 sm:gap-4">
        <span className={`w-8 shrink-0 text-center font-display text-2xl ${i < 3 ? "text-flood" : "text-foreground-muted"}`}>{i + 1}</span>
        {p.credit ? <a href={p.credit} target="_blank" rel="noreferrer" title={`Photo of ${p.name} on Wikimedia Commons`}><PlayerPhoto src={p.photo} name={p.name} size={56} /><span className="sr-only">Photo credit for {p.name}</span></a> : <PlayerPhoto src={p.photo} name={p.name} size={56} />}
        <span className="min-w-0"><span className="block break-words text-base font-semibold sm:text-lg">{p.name}</span><span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-foreground-muted"><Crest name={p.team} src={p.crest} size={18} />{p.team}<Flag country={p.country} size={15} /><span>{p.spots.map((r) => ROLE_NAMES[r].toLowerCase()).join(" or ")}</span></span></span>
                <span className="ml-auto max-w-32 shrink-0 text-right"><span className="block font-display text-3xl">{showStat(by, p.value)}</span><span className="block text-xs text-foreground-muted">{STATS[by].short}</span></span>
      </div>
      <p className="mt-2 text-sm sm:pl-12">{[...p.facts, ...measures.filter((m) => m !== by && p.values[m] != null && !["leagueGoals", "europeGoals", "cleanSheets", "saves"].includes(m)).slice(0, 3).map((m) => `${showStat(m, p.values[m]!)} ${STATS[m].short}`)].join(", ")}</p>
      {p.standing && <p className="mt-1 text-xs text-foreground-muted sm:pl-12">{p.team}: {p.standing.place ? `${ordinal(p.standing.place)} in ${p.league}, ` : `${p.league}, `}{p.standing.points} points from {p.standing.played} games</p>}
      {p.compare && <Link href={`/players/compare?ids=${encodeURIComponent(p.compare)}`} className="link mt-1 inline-flex min-h-11 items-center text-sm sm:pl-12">Compare with someone</Link>}
    </li>
  );
}

export default async function BestPage({ params }: Props) {
  const [scope, spot, by, find] = ((await params).view ?? []).map(unslug), q = { in: scope, position: spot, find: find?.replace("|", "~") }, d = bestPlayers({ scope, spot, by, find: q.find });
  if (!d) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><h1 className="font-display text-3xl sm:text-4xl">Top by position</h1><div className="mt-6"><SetupNotice /></div></main>;
  // Made-up addresses must not each become a saved page.
  if ((scope && d.scope.id !== scope) || (spot && d.spot !== spot) || (by && by !== "-" && d.by !== by) || (q.find && !d.found)) notFound();
  const to = (spot: string) => bestHref(d.scope.id, spot), line = SPOTS.find((s) => s.id === d.spot)!.line, name = SPOTS.find((s) => s.id === d.spot)!.name;
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl sm:text-4xl">Top by position</h1>
      <p className="mb-5 mt-2 max-w-prose text-foreground-muted">{d.scope.basis === "model" ? "The season's best in every position, from players in the Champions League. Choose a position for the full list." : "Each list is in order of one recorded figure, and you choose which."}</p>
      <div className="grid items-start gap-x-8 lg:grid-cols-2"><PlayerFinder key={`${q.in}${q.position}${q.find}`} lists />
      <ScopePicker scopes={d.scopes.map(({ id, label, group }) => ({ id, label, group }))} scope={d.scope.id} spot={d.spot} /></div>
      <details><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><Info size={17} aria-hidden="true" />What this list is based on</summary><div className="max-w-prose space-y-2 pb-3 text-sm text-foreground-muted"><p>{d.scope.note}</p>{d.missing.length > 0 && <p>Still reading squads, so these leagues aren&apos;t in yet: {d.missing.join(", ")}.</p>}<p><Link href="/players/rankings" className="link">For scores built from full match counts, see player rankings</Link>.</p></div></details>
      <div className="mt-3 grid items-start gap-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section aria-label="Leader in each position" className="lg:sticky lg:top-6">
          <div className="relative aspect-[4/5] overflow-hidden rounded-3xl border border-panel-border bg-gradient-to-b from-[#1d2a7a] to-[#141a52]">
            <svg viewBox="0 0 400 500" className="absolute inset-0 h-full w-full" fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="2" aria-hidden="true"><path d="M14 14h372v472H14ZM14 250h372M110 14v70h180V14M110 486v-70h180v70" /><circle cx="200" cy="250" r="48" /></svg>
            {PLACE.map(([r, x, y]) => { const p = d.leaders[r]; return !p ? <Link key={r} href={rankHref({ position: { LB: "FB", RB: "FB", LW: "W", RW: "W" }[r as string] ?? r })} className="absolute w-[31%] -translate-x-1/2 -translate-y-1/2 text-center text-xs text-foreground-muted hover:text-foreground" style={{ left: `${x}%`, top: `${y}%` }}><b className="block">{r === "DM" ? "CDM" : r === "AM" ? "CAM" : r}</b>Not recorded here<span className="block underline">See where it is</span></Link> : (
              <Link key={r} href={`${to(r)}#list`} aria-current={d.spot === r ? "true" : undefined} className="group absolute flex w-[31%] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center" style={{ left: `${x}%`, top: `${y}%` }}>
                <span className={`rounded-full ring-4 transition-transform group-hover:-translate-y-0.5 ${d.spot === r ? "ring-flood" : "ring-white/15"}`}><PlayerPhoto src={p.photo} name={p.name} size={50} /></span>
                <span className="mt-1 max-w-full truncate rounded-md bg-ink/75 px-1.5 text-xs font-semibold sm:text-sm">{p.name.split(" ").length > 1 ? p.name.split(" ").slice(1).join(" ") : p.name}</span><span className="text-xs text-foreground-muted">{r === "DM" ? "CDM" : r === "AM" ? "CAM" : r}{d.borrowed.includes(r) && ", Premier League"}</span>
              </Link>); })}
          </div>
          <p className="mt-2 text-center text-xs text-foreground-muted">{d.scope.basis === "model" ? "The highest estimate in each position. Choose one for the full list." : "The leader on the main figure recorded for each position. Choose one for the full list."}{d.borrowed.length > 0 && " Spots marked Premier League come from that league only, because nobody counts tackles, passes or saves for free in the others."}</p>
        </section>
        <section id="list" aria-label="Ranking" className="scroll-mt-20">
          <nav aria-label="Position" className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5">{LINES.map(([id, label]) => <Link key={id} href={to(id)} scroll={false} aria-current={line === id ? "true" : undefined} className={`btn !px-1 text-center ${line === id ? "btn-solid" : ""}`}>{label}</Link>)}</div>
            {line !== "GKP" && <div className="flex flex-wrap gap-1.5">{SPOTS.filter((s) => s.line === line).map((s) => <Link key={s.id} href={to(s.id)} scroll={false} aria-current={d.spot === s.id ? "page" : undefined} className={`btn ${d.spot === s.id ? "border-flood text-flood" : ""}`}>{s.name}</Link>)}</div>}
          </nav>
          <h2 className="mt-6 flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Trophy size={19} aria-hidden="true" /></span>{name}</h2>
          {d.from.id !== d.scope.id && <p className="mt-3 rounded-2xl bg-warning/10 p-4 text-sm"><b>Premier League players only.</b> No free source counts what this position does in the other leagues this season, so this isn&apos;t a list for all of Europe.</p>}
          {d.by === "estimate" && <p className="mt-3 max-w-prose rounded-2xl bg-warning/10 p-4 text-sm">{SPOTS.find((s) => s.id === d.spot)!.line === d.spot && d.spot !== "GKP" ? "This is an estimate from our own model, not a count. It's strongest for strikers and weakest for centre-backs, so compare players in the same position first." : <>This is an estimate from our own model, not a count. In testing it matched the full score <b>{estimateTrust(d.spot === "GKP" ? "GK" : (d.spot as Role), d.from.basis)?.word}</b> for this position.{d.from.basis !== "fpl" && ["GKP", "CB"].includes(d.spot) && " Here it mostly tells you how strong his club is."}</>}</p>}
          {d.measures.length > 1 && <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><ArrowDownWideNarrow size={16} aria-hidden="true" />In order of: {d.by && STATS[d.by].name.toLowerCase()}</summary><nav aria-label="Order by"><div className="flex flex-wrap gap-1.5">{d.measures.map((m) => <Link key={m} href={bestHref(d.scope.id, d.spot, m)} scroll={false} aria-current={m === d.by ? "true" : undefined} className={`btn text-left ${m === d.by ? "border-flood text-flood" : ""}`}>{STATS[m].name}</Link>)}</div></nav></details>}
          {d.by && <p className="mb-4 mt-2 text-sm text-foreground-muted">{num(d.pool)} players in {d.from.label}.{STATS[d.by].low && " Lowest first."}{(d.by === "conceded" || d.by === "cleanSheets") && " This is shared with the whole team, not one player's doing."}{(d.by === "actions" || d.by === "tackles" || d.by === "recoveries") && " Players in teams that see less of the ball get more chances to do this."}</p>}
          {d.rows.length ? <ol className="space-y-2.5">{d.rows.map((p, i) => <Row key={p.key} p={p} i={i} by={d.by!} measures={d.measures} on={d.found?.row.key === p.key} />)}{d.found && d.found.place > d.rows.length && <><li className="py-1 text-center text-sm text-foreground-muted">Further down the list</li><Row p={d.found.row} i={d.found.place - 1} by={d.by!} measures={d.measures} on /></>}</ol> : <div className="panel mt-4 p-5 text-sm"><p className="font-semibold">Not available</p><p className="mt-2 text-foreground-muted">{d.scope.basis === "record" ? "No free source records tackles, passes, saves or mistakes for these leagues, so there's nothing fair to order this position by." : "No one in this position has played enough to be listed here."}</p>{d.scope.basis === "record" && <p className="mt-3 flex flex-wrap gap-2">{d.scopes.filter((s) => s.basis === "fpl" || s.id === "SB-WC|2022" || s.id === "2015-16").map((s) => <Link key={s.id} className="btn" href={bestHref(s.id, d.spot)}>{s.label}</Link>)}</p>}</div>}
        </section>
      </div>
      <p className="mt-8 max-w-prose text-xs text-foreground-muted">Squads, positions, league games and caps come from Wikipedia (CC BY-SA 4.0); Premier League numbers from the Fantasy Premier League feed; counted matches from StatsBomb open data. League places and points are counted from results on record, by points and then goal difference. They don&apos;t include points deductions, and they never change a player&apos;s place in a list. Select a photo for its photographer and licence.</p>
    </main>
  );
}
