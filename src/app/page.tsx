import Link from "next/link";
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

export default async function Home() {
  const [fixtures, topPlayers, { rated: teamStrength, unrated }] = await Promise.all([
    getUpcomingFixturePredictions(10),
    getTopPredictedPlayers(8).catch(() => []),
    getTeamStrengthPoints().catch(() => ({ rated: [], unrated: [] as string[] })),
  ]);

  return (
    <main>
      <section className="relative overflow-hidden border-b border-panel-border">
        <div className="grid-fade pointer-events-none absolute inset-0 z-0" aria-hidden="true" />
        <div className="relative z-10 mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">
            Dixon-Coles · 10 seasons of history · live FPL data
          </p>
          <h1 className="mt-4 max-w-2xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            Every scoreline, points total, and XI —{" "}
            <span className="text-accent">computed, not guessed.</span>
          </h1>
          <p className="mt-5 max-w-xl text-foreground-muted sm:text-lg">
            Formbook runs a real statistical model — team strength built from a decade of results,
            head-to-head history, and each player&apos;s underlying xG/xA — to predict scorelines,
            FPL points, and the optimal Team of the Week. It updates every time the data does.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/players"
              className="rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
            >
              Search a player
            </Link>
            <Link
              href="/team-of-the-week"
              className="rounded-md border border-panel-border bg-panel px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-white/5"
            >
              This week&apos;s Team of the Week
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        <div className="mb-6">
          <h2 className="font-display text-xl font-semibold sm:text-2xl">The model at a glance</h2>
          <p className="text-sm text-foreground-muted">
            What the numbers say about the next gameweek, and how much to trust them.
          </p>
        </div>

        <div className="space-y-4">
          <GameweekOutlook fixtures={fixtures} />

          <div className="grid gap-4 lg:grid-cols-2">
            {fixtures.length > 0 && (
              <ChartPanel title="Expected goals by fixture" subtitle="How many goals the model expects each side to score. Click a row for the full breakdown.">
                <FixtureXgChart fixtures={fixtures} />
              </ChartPanel>
            )}
            {topPlayers.length > 0 && (
              <ChartPanel title="Top predicted FPL scorers" subtitle="Highest expected points for the next fixture. Click a bar to open the player.">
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
                    Not shown: {unrated.join(", ")} — too little match history to rate yet.
                  </p>
                )}
              </ChartPanel>
            )}
            <ChartPanel title="Track record" subtitle="How the same model would have done last season.">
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
            All fixtures →
          </Link>
        </div>

        {fixtures.length === 0 ? (
          <p className="panel p-6 text-sm text-foreground-muted">
            No fixtures on the board right now — check back closer to the next gameweek.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fixtures.slice(0, 6).map((f) => (
              <FixtureCard key={f.fixtureId} prediction={f} compact />
            ))}
          </div>
        )}
      </section>

      <section className="border-t border-panel-border bg-background-elevated">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:px-6 md:grid-cols-3">
          <FeatureCard
            title="Player search"
            body="Look up any Premier League player and see their next fixture's predicted scoreline and expected FPL points, built from their own underlying xG and xA."
            href="/players"
            cta="Search players"
          />
          <FeatureCard
            title="Scoreline predictions"
            body="Every upcoming match gets a full probability matrix — most likely scoreline, win/draw/loss odds, BTTS, and over/under 2.5, from a Dixon-Coles Poisson model."
            href="/fixtures"
            cta="View fixtures"
          />
          <FeatureCard
            title="Team of the Week"
            body="An optimal XI picked automatically from predicted points across the whole league — formation, captain, and vice-captain, decided entirely by the model."
            href="/team-of-the-week"
            cta="See this week's XI"
          />
        </div>
      </section>
    </main>
  );
}

function FeatureCard({
  title,
  body,
  href,
  cta,
}: {
  title: string;
  body: string;
  href: string;
  cta: string;
}) {
  return (
    <div className="panel flex flex-col gap-3 p-6">
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      <p className="flex-1 text-sm text-foreground-muted">{body}</p>
      <Link href={href} className="text-sm font-medium text-accent hover:underline">
        {cta} →
      </Link>
    </div>
  );
}
