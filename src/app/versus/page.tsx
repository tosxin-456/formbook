import { Activity, ArrowLeftRight, BrainCircuit, CalendarDays, ChevronRight, History, Shield } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/lib/platform/db";
import { currentId, getDuel, getMeetings, getRatingReport, pointsPerGame, searchTeams, splitPair, type Form, type Season } from "@/lib/platform/duel";
import { Crest, Flag } from "@/components/layout/Crest";
import { TrendChart } from "@/components/charts/TrendChart";
import { DuelSearch } from "@/components/match/DuelSearch";
import { ResultRow } from "@/components/match/ResultRow";
import { SetupNotice } from "@/components/match/SetupNotice";
import { Squads, SquadsLoading } from "@/components/versus/Squads";
import { day, fullDate, num, pct, ordinal } from "@/lib/format";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ home?: string; away?: string; q?: string }> };
const load = async (p: Props["searchParams"]) => { const { home, away } = await p; return getDb() && Number(home) && Number(away) ? getDuel(Number(home), Number(away)) : null; };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const d = await load(searchParams);
  return { title: d ? `${d.home.name} v ${d.away.name}: head to head | Formbook` : "Team v team | Formbook" };
}

const CLASSICS = [["Arsenal", "Barcelona"], ["Real Madrid", "Barcelona"], ["Liverpool", "Manchester United"], ["Inter", "AC Milan"], ["Bayern Munich", "Dortmund"], ["Celtic", "Rangers"], ["PSG", "Marseille"], ["Ajax", "Feyenoord"], ["Benfica", "Porto"]];

function Title({ icon: Icon, children }: { icon: typeof Shield; children: React.ReactNode }) {
  return <h2 className="flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Icon size={19} aria-hidden="true" /></span>{children}</h2>;
}
function FigureRow({ label, v, digits = 2, low }: { label: string; v: [number, number]; digits?: number; low?: boolean }) {
  const top = Math.max(...v) || 1, lead = v[0].toFixed(digits) === v[1].toFixed(digits) ? -1 : (v[0] > v[1]) !== !!low ? 0 : 1;
  return (
    <li className="border-t border-panel-border py-3 first:border-0">
      <span className="flex items-baseline justify-between"><b className={`font-display text-3xl ${lead === 0 ? "" : "text-foreground-muted"}`}>{v[0].toFixed(digits)}</b><span className="text-center font-semibold">{label}{low && <span className="block text-xs font-normal text-foreground-muted">Lower is better</span>}</span><b className={`font-display text-3xl ${lead === 1 ? "" : "text-foreground-muted"}`}>{v[1].toFixed(digits)}</b></span>
      <span className="mt-2 grid grid-cols-2 gap-1.5" aria-hidden="true"><span className="flex h-2 justify-end rounded-l-full bg-background-elevated"><span className="rounded-l-full bg-home" style={{ width: `${(100 * v[0]) / top}%` }} /></span><span className="flex h-2 rounded-r-full bg-background-elevated"><span className="rounded-r-full bg-away" style={{ width: `${(100 * v[1]) / top}%` }} /></span></span>
    </li>
  );
}
function FormList({ name, list }: { name: string; list: Form[] }) {
  return (
    <div className="min-w-0"><h3 className="font-semibold">{name}</h3>
      {list.length === 0 && <p className="mt-2 text-sm text-foreground-muted">No finished matches on record.</p>}
      <ul className="mt-2">{list.slice(0, 6).map((f) => { const r = f.gf > f.ga ? "Won" : f.gf === f.ga ? "Drew" : "Lost"; return <li key={f.id}><Link href={`/match/${f.id}`} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-panel-hover"><span className={`w-11 shrink-0 rounded-md py-0.5 text-center text-xs font-bold ${r === "Won" ? "bg-accent text-ink" : r === "Drew" ? "bg-background-elevated" : "border border-panel-border text-foreground-muted"}`}>{r}</span><b className="font-mono">{f.gf}–{f.ga}</b><span className="min-w-0 truncate">{f.home ? "v" : "at"} {f.opponent}</span><span className="ml-auto shrink-0 text-xs text-foreground-muted">{day(f.date)}</span></Link></li>; })}</ul>
    </div>
  );
}

export default async function VersusPage({ searchParams }: Props) {
  if (!getDb()) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><SetupNotice /></main>;
  const p = await searchParams, d = await load(searchParams);
  if (!d && p.q) { const two = splitPair(p.q); if (two?.[0][0] && two[1][0]) redirect(`/versus?home=${two[0][0].id}&away=${two[1][0].id}`); }
  if (!d) {
    const ready = CLASSICS.flatMap(([a, b]) => { const h = searchTeams(a, 1)[0], w = searchTeams(b, 1)[0]; return h && w ? [{ h, w, n: getMeetings(h.id, w.id).length }] : []; });
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-3xl sm:text-4xl">Team v team</h1>
        <p className="mb-5 mt-2 max-w-prose text-foreground-muted">Name any two clubs. You get every meeting, how strong each one is now, and each player next to their opposite number.</p>
        {p.home && p.away && <p className="panel mb-4 p-4 text-sm">{currentId(Number(p.home)) === currentId(Number(p.away)) ? "That's the same club twice. Pick a different opponent." : "One of those clubs isn't in the database. Search for them by name."}</p>}
        <DuelSearch start={p.q ?? ""} />
        <h2 className="mt-10 font-display text-xl">Or start with a classic</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{ready.map(({ h, w, n }) => <li key={`${h.id}-${w.id}`}><Link href={`/versus?home=${h.id}&away=${w.id}`} className="panel flex h-full items-center gap-4 p-4 transition-colors hover:border-accent hover:bg-panel-hover"><span className="flex -space-x-3"><Crest name={h.name} src={h.crest} size={46} /><Crest name={w.name} src={w.crest} size={46} /></span><span className="min-w-0"><span className="block font-semibold">{h.name} v {w.name}</span><span className="block text-xs text-foreground-muted">{n} {n === 1 ? "meeting" : "meetings"} on record</span></span></Link></li>)}</ul>
      </main>
    );
  }
  const { home, away, record: r, forecast: f, ratings } = d, n = d.meetings.length, report = getRatingReport(), now = d.seasons[0] && d.seasons[1] ? (d.seasons as [Season, Season]) : null;
  const pens = d.meetings.filter((m) => m.ending?.startsWith("pens")).length, wins = [[`${home.name} wins`, r.home, "bg-home"], ["Draws", r.draw, "bg-draw"], [`${away.name} wins`, r.away, "bg-away"]] as const;
  return (
    <main>
      <section className="border-b border-panel-border bg-gradient-to-b from-[#23287a]/70 to-background">
        <div className="mx-auto max-w-5xl px-4 pb-8 pt-6 sm:px-6">
          <DuelSearch key={`${home.id}-${away.id}`} />
          <h1 className="mt-9 grid grid-cols-[1fr_auto_1fr] items-start gap-3 sm:gap-8">
            {[home, away].map((t, i) => <span key={t.id} className={`flex min-w-0 flex-col items-center gap-3 text-center ${i ? "order-3" : "order-1"}`}><Crest name={t.name} src={t.crest} size={100} /><span className="w-full break-words font-display text-2xl leading-tight sm:text-4xl">{t.name}</span><span className="flex items-center gap-1.5 text-sm font-normal text-foreground-muted"><Flag country={t.country} />{t.country}</span></span>)}
            <span className="order-2 mt-8 font-display text-2xl text-flood">v</span>
          </h1>
          {n > 0 ? (
            <div className="mx-auto mt-7 max-w-2xl">
              <dl className="grid grid-cols-3 text-center">{wins.map(([label, v, tone]) => <div key={label} className="flex flex-col-reverse"><dt className="flex items-center justify-center gap-1.5 text-xs text-foreground-muted sm:text-sm"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone}`} aria-hidden="true" />{label}</dt><dd className="font-display text-4xl sm:text-5xl">{v}</dd></div>)}</dl>
              <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">{wins.filter(([, v]) => v).map(([l, v, tone]) => <span key={l} className={tone} style={{ width: `${(100 * v) / n}%` }} />)}</div>
              <p className="mt-3 text-center text-sm text-foreground-muted">{n} {n === 1 ? "meeting" : "meetings"} since {d.meetings[n - 1].date.slice(0, 4)}. Goals: {home.name} {r.hg}, {away.name} {r.ag}.{pens > 0 && ` ${pens === 1 ? "One went" : `${pens} went`} to penalties and ${pens === 1 ? "counts as a draw" : "count as draws"}.`}</p>
            </div>
          ) : <p className="mt-7 text-center text-foreground-muted">No meeting between these two in our records.</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">{d.next && <Link href={`/match/${d.next.id}`} className="btn border-flood bg-flood text-ink"><CalendarDays size={17} aria-hidden="true" />They meet on {day(d.next.kickoff ?? d.next.date)}</Link>}<Link href={`/versus?home=${away.id}&away=${home.id}`} className="btn"><ArrowLeftRight size={16} aria-hidden="true" />Swap sides</Link></div>
        </div>
      </section>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="panel p-5 sm:p-6">
            <Title icon={Shield}>This season in the league</Title>
            {now ? (<>
              <p className="mt-3 flex justify-between gap-4 text-sm text-foreground-muted">{now.map((s, i) => <span key={i} className={i ? "text-right" : ""}>{s.comp} {s.season}<span className="block">{s.played} played: {s.won} won, {s.drawn} drawn, {s.lost} lost</span></span>)}</p>
              <ul className="mt-2"><FigureRow label="Goals scored per game" v={[now[0].gf / now[0].played, now[1].gf / now[1].played]} /><FigureRow label="Goals conceded per game" low v={[now[0].ga / now[0].played, now[1].ga / now[1].played]} /><FigureRow label="Points per game" v={[pointsPerGame(now[0]), pointsPerGame(now[1])]} /><FigureRow label="Games without conceding" digits={0} v={[now[0].clean, now[1].clean]} /></ul>
              <p className="mt-3 text-xs text-foreground-muted">Counted from {num(now[0].played + now[1].played)} league results.{now[0].comp !== now[1].comp && " They play in different leagues, so the opposition isn't the same."}{d.comparable && ratings[0] && ratings[1] && ` Allowing for who they played, our model places ${home.name} ${ordinal(ratings[0].attackRank)} in Europe for attack and ${ordinal(ratings[0].defenceRank)} for defence, and ${away.name} ${ordinal(ratings[1].attackRank)} and ${ordinal(ratings[1].defenceRank)}, out of ${num(ratings[0].of)} clubs.`}</p>
            </>) : <p className="mt-4 text-sm text-foreground-muted">Not available: at least one of these clubs has no league season under way in our records.</p>}
          </section>
          <section className="panel p-5 sm:p-6">
            <Title icon={BrainCircuit}>If they played now</Title>
            {f ? (<>
              {([[`At ${home.name}`, f.home], ["On neutral ground", f.neutral]] as const).map(([label, q]) => <div key={label} className="mt-4"><h3 className="text-sm font-semibold">{label}</h3><ul className="mt-2 grid grid-cols-3 gap-2">{q.map((v, i) => <li key={i} className="coupon-cell p-3" data-top={v === Math.max(...q)} style={{ "--fill": pct(v), "--tone": ["var(--home-color)", "var(--draw-color)", "var(--away-color)"][i] } as React.CSSProperties}><span className="block truncate text-xs font-semibold">{[home.name, "Draw", away.name][i]}</span><span className="font-display text-2xl">{pct(v)}</span></li>)}</ul></div>)}
              <p className="mt-4 text-sm">Likeliest score at {home.name}: <b>{f.score[0]}–{f.score[1]}</b>, about {pct(f.scoreP)} of the time.</p>
              <p className="mt-3 text-xs text-foreground-muted">An estimate from the ratings, not a promise. It ignores injuries and line-ups.{report && ` On ${num(report.matches)} European matches it hadn't seen, this method picked the right result ${pct(report.accuracy)} of the time; always picking the home side got ${pct(report.baseAccuracy)}.`}</p>
            </>) : <p className="mt-4 text-sm text-foreground-muted">We can&apos;t put a fair number on this one. {d.comparable ? "One of them hasn't played enough recent matches in our records." : "Nothing in our results links these two countries' leagues."}</p>}
          </section>
        </div>
        <section className="panel p-5 sm:p-6"><Title icon={Activity}>Latest results</Title><div className="mt-4 grid gap-6 md:grid-cols-2"><FormList name={home.name} list={d.form[0]} /><FormList name={away.name} list={d.form[1]} /></div></section>
        <Suspense fallback={<SquadsLoading />}><Squads home={home} away={away} /></Suspense>
        {d.history && <section className="panel p-5 sm:p-6"><Title icon={Activity}>League points per game, year by year</Title><p className="mb-4 mt-2 max-w-prose text-sm text-foreground-muted">Three for a win and one for a draw, divided by games, from top-flight results on record. The year is when the season began. A gap means no top-flight season on record. Different leagues aren&apos;t equally hard.</p><TrendChart labels={d.history.labels} series={[{ name: home.name, color: "#3d9bf0", values: d.history.home }, { name: away.name, color: "#d98a1f", values: d.history.away }]} ariaLabel={`League points per game of ${home.name} and ${away.name} by year`} /></section>}
        <section>
          <Title icon={History}>Every meeting</Title>
          {n === 0 ? <p className="panel mt-4 p-5 text-sm text-foreground-muted">None on record. We hold league matches from 1993 or 2012 depending on the country, the European Cup and Champions League from 1955, and the Europa and Conference Leagues from 2020. Domestic cups and friendlies aren&apos;t included.</p> : <><ul className="mt-4 space-y-2">{d.meetings.slice(0, 10).map((m) => <ResultRow key={m.id} m={m} />)}</ul>
            {n > 10 && <details className="mt-2"><summary className="btn w-full cursor-pointer list-none">Show the other {n - 10}<ChevronRight size={16} aria-hidden="true" /></summary><ul className="mt-2 space-y-2">{d.meetings.slice(10).map((m) => <ResultRow key={m.id} m={m} />)}</ul></details>}
            <p className="mt-3 max-w-prose text-xs text-foreground-muted">League matches from 1993 or 2012 depending on the country, the European Cup and Champions League from 1955, and the Europa and Conference Leagues from 2020. Domestic cups, the old UEFA Cup and friendlies aren&apos;t in our sources. Last updated with results to {fullDate([d.form[0][0]?.date, d.form[1][0]?.date].filter(Boolean).sort().pop() ?? d.meetings[0].date)}.</p></>}
        </section>
      </div>
    </main>
  );
}
