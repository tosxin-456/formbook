import { CalendarDays, ChartLine, ChevronRight, Crosshair, Goal, History, Radar, Shield, Shirt, Star, Swords, Trophy, UserSearch } from "lucide-react";
import Image from "next/image";
import Link from "@/components/layout/Link";
import { getReport, getUpcoming } from "@/lib/platform/queries";
import { matchUps } from "@/lib/platform/players";
import { DuelSearch } from "@/components/match/DuelSearch";
import { SetupNotice } from "@/components/match/SetupNotice";
import { ResultBar, SIGNALS } from "@/components/match/CouponRow";
import { Crest, Flag, PlayerPhoto } from "@/components/layout/Crest";
import { day, num, pct, time } from "@/lib/format";
import { getUpcomingFixturePredictions } from "@/lib/prediction/engine";
import { getTeamStrengthPoints, getTopPredictedPlayers } from "@/lib/prediction/insights";
import { FixtureCard } from "@/components/predictions/FixtureCard";
import { FixtureXgChart } from "@/components/predictions/FixtureXgChart";
import { GameweekOutlook } from "@/components/predictions/GameweekOutlook";
import { TrackRecord } from "@/components/backtest/TrackRecord";
import { BarList } from "@/components/charts/BarList";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { ScatterChart } from "@/components/charts/ScatterChart";
import { POSITION_COLORS, POSITION_ORDER } from "@/components/charts/theme";

export const dynamic = "force-static";
/** Drops matches that have started. */
export const revalidate = 86400;

/** Biggest leagues first within the next few days, so the front page isn't all lower divisions. */
const HEADLINE = ["ENG1", "ESP1", "ITA1", "GER1", "FRA1", "POR1", "NED1", "ENG2", "SCO1", "BEL1"];

export default async function Home() {
  const upcoming = getUpcoming(), report = getReport();
  const rank = (c: string) => (HEADLINE.indexOf(c) + 1 || 99);
  const soon = (upcoming ?? []).filter((m) => upcoming![0] && Date.parse(m.date) <= Date.parse(upcoming![0].date) + 3 * 86_400_000);
  const next = [...soon].sort((a, b) => rank(a.comp) - rank(b.comp) || (a.kickoff ?? a.date).localeCompare(b.kickoff ?? b.date)).slice(0, 12);
  // The closest call from the biggest league on show makes the best poster.
  const star = next.filter((m) => m.comp === next[0].comp).sort((a, b) => Math.max(...a.p) - Math.max(...b.p))[0];
  const duel = matchUps()[0];
  const ensemble = report?.models.find((m) => m.id === "ensemble")?.test, base = report?.models.find((m) => m.id === "base-rate")?.test;
  const picks = (["home", "away", "over", "btts", "draw", "market"] as const).map((s) => {
    const value = (m: (typeof soon)[number]) => ({ home: m.p[0], away: m.p[2], over: m.over25, btts: m.btts, draw: m.p[1], market: Math.max(...m.p.map((p, i) => Math.abs(p - (m.market?.[i] ?? p)))) })[s];
    const list = (upcoming ?? []).filter((m) => m.signals.includes(s)).sort((a, b) => value(b) - value(a));
    return { signal: s, n: list.length, best: list[0], value: list[0] ? value(list[0]) : 0 };
  }).filter((x) => x.best);
  const [fixtures, topPlayers, { rated: teamStrength, unrated }] = await Promise.all([
    getUpcomingFixturePredictions(10).catch(() => []),
    getTopPredictedPlayers(8).catch(() => []),
    getTeamStrengthPoints().catch(() => ({ rated: [], unrated: [] as string[] })),
  ]);

  return (
    <main>
      <section className="relative isolate overflow-hidden">
        <Image src="/photos/stand.webp" alt="" fill priority sizes="100vw" className="-z-10 object-cover object-[50%_40%] opacity-45 mix-blend-luminosity" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#2a2f8f]/60 via-background/70 to-background" aria-hidden="true" />
        <div className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
          {star ? (
            <Link href={`/match/${star.id}`} className="group block">
              <p className="flex items-center justify-center gap-2 text-sm text-foreground-muted"><Flag country={star.country} />{star.compName}, {day(star.kickoff ?? star.date)} at {time(star.kickoff)}</p>
              <h1 className="mt-6 grid grid-cols-[1fr_auto_1fr] items-start gap-3 sm:gap-8">
                <span className="flex flex-col items-center gap-4 text-center"><span className="transition-transform group-hover:-translate-y-1"><Crest name={star.home.name} src={star.home.crest} size={108} /></span><span className="font-display text-3xl font-black sm:text-5xl">{star.home.name}</span></span>
                <span className="mt-10 font-display text-2xl font-bold text-flood">v</span>
                <span className="flex flex-col items-center gap-4 text-center"><span className="transition-transform group-hover:-translate-y-1"><Crest name={star.away.name} src={star.away.crest} size={108} /></span><span className="font-display text-3xl font-black sm:text-5xl">{star.away.name}</span></span>
              </h1>
              <div className="mx-auto mt-7 max-w-2xl"><ResultBar m={star} tall /><p className="mt-3 flex items-center justify-center gap-1 text-center text-sm">Likeliest score {star.score[0]}–{star.score[1]}. <span className="inline-flex items-center font-bold text-flood group-hover:underline">See why<ChevronRight size={16} aria-hidden="true" /></span></p></div>
            </Link>
          ) : <SetupNotice />}
        </div>
      </section>

      <section aria-label="Search any two teams" className="mx-auto max-w-3xl px-4 pb-8 sm:px-6"><DuelSearch /></section>

      <nav aria-label="Start here" className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 sm:px-6 md:grid-cols-3">
        {([["/fixtures", CalendarDays, "Matches", `${num(upcoming?.length ?? 0)} predicted`], ["/versus", Shield, "Team v team", "Head to head"], ["/players/compare", Swords, "Compare players", "Across leagues"], ["/players/best", Trophy, "Top by position", "Every top flight"], ["/fixtures/past", History, "Past matches", "Pick any date"], ["/scanner", Radar, "Scanner", "Find strong calls"], ["/players", UserSearch, "Find a player", "Expected points"], ["/team-of-the-week", Shirt, "Team of the week", "Best eleven"], ["/shots", Crosshair, "Shot maps", "Every shot"]] as const).map(([href, Icon, title, text]) => (
          <Link key={href} href={href} className="panel flex flex-col gap-3 p-4 transition-colors hover:border-accent hover:bg-panel-hover"><span className="icon-tile"><Icon size={20} aria-hidden="true" /></span><span><span className="block font-display text-lg font-bold">{title}</span><span className="block text-sm text-foreground-muted">{text}</span></span></Link>
        ))}
      </nav>

      {next.length > 0 && (
        <section className="mx-auto max-w-6xl pt-12">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6"><h2 className="flex items-center gap-3 font-display text-2xl font-bold"><span className="icon-tile"><CalendarDays size={19} aria-hidden="true" /></span>Coming up</h2><Link href="/fixtures" className="link inline-flex items-center text-sm">All matches<ChevronRight size={16} aria-hidden="true" /></Link></div>
          <ul className="scrollbar-thin relative mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 sm:px-6">
            {next.map((m) => (
              <li key={m.id} className="w-64 shrink-0 snap-start"><Link href={`/match/${m.id}`} className="panel flex h-full flex-col gap-4 p-4 transition-colors hover:border-accent hover:bg-panel-hover">
                <span className="flex items-center gap-2 text-xs text-foreground-muted"><Flag country={m.country} />{m.compName}<span className="ml-auto">{day(m.kickoff ?? m.date)}, {time(m.kickoff)}</span></span>
                <span className="grid grid-cols-2 gap-2 text-center">{[m.home, m.away].map((t) => <span key={t.id} className="flex min-w-0 flex-col items-center gap-2"><Crest name={t.name} src={t.crest} size={52} /><span className="w-full truncate text-sm font-semibold" title={t.name}>{t.name}</span></span>)}</span>
                <span className="mt-auto"><ResultBar m={m} /></span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      {duel && (
        <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
          <Link href={`/players/compare?ids=${encodeURIComponent(duel.players.map((p) => p.key).join(","))}`} className="group relative grid items-center gap-5 overflow-hidden rounded-3xl bg-gradient-to-r from-[#24549b] via-[#3a2f86] to-[#8a5a1c] p-6 sm:grid-cols-[auto_1fr_auto] sm:p-8">
            <span className="flex justify-center gap-6 sm:contents">
              {duel.players.slice(0, 2).map((p, i) => <span key={p.key} className={`flex flex-col items-center gap-2 text-center ${i ? "sm:order-3" : ""}`}><span className="rounded-full ring-4 ring-white/20"><PlayerPhoto src={p.photo} name={p.name} size={120} /></span><span className="font-display text-xl font-bold">{p.name}</span></span>)}
            </span>
            <span className="text-center sm:order-2"><span className="block font-display text-3xl font-black sm:text-4xl">Who&apos;s better?</span><span className="mx-auto mt-2 block max-w-sm text-sm text-foreground/85">Put any two, three or four players side by side, even from different leagues.</span><span className="btn mt-4 border-flood bg-flood text-ink"><Swords size={17} aria-hidden="true" />Compare them</span></span>
          </Link>
        </section>
      )}

      {picks.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-3 font-display text-2xl font-bold"><span className="icon-tile"><Radar size={19} aria-hidden="true" /></span>Standing out over the next four weeks</h2><Link href="/scanner" className="link text-sm">Open the scanner</Link></div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {picks.map(({ signal, n, best, value }) => { const Icon = SIGNALS[signal].icon; return (
              <li key={signal} className="panel relative p-4 transition-colors hover:border-accent hover:bg-panel-hover">
                <div className="flex items-center gap-3"><span className="icon-tile"><Icon size={19} aria-hidden="true" /></span><h3 className="font-semibold">{SIGNALS[signal].label}</h3><span className="ml-auto whitespace-nowrap font-display text-2xl font-black">{signal === "market" ? `${Math.round(value * 100)} pts` : pct(value)}</span></div>
                <Link href={`/match/${best.id}`} className="mt-4 flex items-center gap-2 text-sm after:absolute after:inset-0">
                  <Crest name={best.home.name} src={best.home.crest} size={32} /><Crest name={best.away.name} src={best.away.crest} size={32} />
                  <span className="min-w-0"><span className="block truncate font-medium">{best.home.name} v {best.away.name}</span><span className="block truncate text-xs text-foreground-muted">{best.compName}, {day(best.kickoff ?? best.date)}</span></span>
                </Link>
                {n > 1 && <Link href={`/scanner?signal=${signal}`} className="link relative z-10 mt-2 inline-block text-xs">{n - 1} more like this</Link>}
              </li>
            ); })}
          </ul>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        <div className="mb-6">
          <h2 className="flex items-center gap-3 font-display text-xl font-semibold sm:text-2xl"><span className="icon-tile"><Trophy size={19} aria-hidden="true" /></span>Premier League gameweek</h2>
          <p className="text-sm text-foreground-muted">
            The next round for Fantasy Premier League players: likely results, goals and points.
          </p>
        </div>

        <div className="space-y-4">
          <GameweekOutlook fixtures={fixtures} />

          <div className="grid gap-4 lg:grid-cols-2">
            {fixtures.length > 0 && (
              <ChartPanel icon={Goal} title="Expected goals by fixture" subtitle="How many goals the model expects each side to score. Click a row for the full breakdown.">
                <FixtureXgChart fixtures={fixtures} />
              </ChartPanel>
            )}
            {topPlayers.length > 0 && (
              <ChartPanel icon={Star} title="Top predicted FPL scorers" subtitle="Highest expected points for the next fixture. Click a bar to open the player.">
                <ChartLegend items={POSITION_ORDER.map((pos) => ({ name: pos, color: POSITION_COLORS[pos] }))} />
                <BarList
                  labelWidth="w-40 sm:w-48"
                  rows={topPlayers.map((p) => ({
                    label: p.element.web_name,
                    sublabel: `${p.team.short} ${p.opponent.venue === "H" ? "vs" : "@"} ${p.opponent.short}`,
                    value: p.totalPoints,
                    display: p.totalPoints.toFixed(1),
                    color: POSITION_COLORS[p.position],
                    href: `/players/${p.element.id}`,
                  }))}
                />
              </ChartPanel>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {teamStrength.length > 0 && (
              <ChartPanel
                icon={Shield}
                title="Team strength, as the model sees it"
                subtitle="Goals a side is expected to score and concede per game against a league-average opponent. Top right is the strongest."
              >
                <ScatterChart
                  points={teamStrength.map((t) => ({ id: t.id, label: t.short, x: t.attack, y: t.defence }))}
                  xTitle="Attack (goals scored vs average)"
                  yTitle="Defence (goals conceded vs average)"
                  invertY
                  guide={1}
                  height={340}
                  xShort="Scores"
                  yShort="Concedes"
                  unit="× avg"
                />
                {unrated.length > 0 && (
                  <p className="mt-2 text-xs text-foreground-muted">
                    Not shown: {unrated.join(", ")}. Too little match history to rate yet.
                  </p>
                )}
              </ChartPanel>
            )}
            <ChartPanel icon={ChartLine} title="Track record" subtitle="How the same model would have done last season.">
              <TrackRecord />
            </ChartPanel>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold sm:text-2xl">Next gameweek, predicted</h2>
            <p className="text-sm text-foreground-muted">Scorelines and win probabilities for every upcoming fixture.</p>
          </div>
          <Link href="/fixtures" className="text-sm font-medium text-secondary hover:underline">
            All fixtures
          </Link>
        </div>

        {fixtures.length === 0 ? (
          <p className="panel p-6 text-sm text-foreground-muted">
            No fixtures on the board right now. Check back closer to the next gameweek.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fixtures.slice(0, 6).map((f) => (
              <FixtureCard key={f.fixtureId} prediction={f} compact />
            ))}
          </div>
        )}
      </section>

      {ensemble && base && (
        <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6"><div className="panel flex flex-col gap-4 p-6 sm:flex-row sm:items-center"><span className="icon-tile"><ChartLine size={19} aria-hidden="true" /></span><p className="max-w-prose flex-1">Tested on {num(ensemble.n)} matches it never trained on, the model called {pct(ensemble.accuracy)} of results right. Always picking the home side gets {pct(base.accuracy)}, and the bookmakers still do a little better.</p><Link href="/performance" className="btn shrink-0">See the track record</Link></div></section>
      )}
    </main>
  );
}
