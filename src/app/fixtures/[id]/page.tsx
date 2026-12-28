import { Goal, Shield, TrendingUp } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getFplPrediction } from "@/lib/platform/queries";
import { getEngineData, predictFixture, getRecentForm, ratingFor } from "@/lib/prediction/engine";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { TrendChart } from "@/components/charts/TrendChart";
import { AWAY_COLOR, HOME_COLOR } from "@/components/charts/theme";
import { ScoreMatrix } from "@/components/predictions/ScoreMatrix";
import { FormStrip } from "@/components/predictions/FormStrip";
import { OutcomeMarket, matchOutcomeRows, totalGoalsRows } from "@/components/predictions/OutcomeMarket";

/** Kept, and read again from the Fantasy Premier League feed at most once a day. */
export const dynamic = "force-static";
export const revalidate = 86400;
export const generateStaticParams = () => [] as { id: string }[];

export default async function FixtureDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const fixtureId = Number(id);
  // Fantasy Premier League fixture numbers now lead to the full match page. The view below remains for when there's no database.
  const linked = getFplPrediction(fixtureId);
  if (linked) redirect(`/match/${linked.matchId}`);
  const data = await getEngineData();
  const fixture = data.fixtures.find((f) => f.id === fixtureId);
  if (!fixture) notFound();

  const prediction = await predictFixture(fixture);
  if (!prediction) notFound();

  const { homeTeam, awayTeam, match, goals, headToHead } = prediction;
  const homeForm = getRecentForm(data.matches, homeTeam.name, 6);
  const awayForm = getRecentForm(data.matches, awayTeam.name, 6);

  // P(each side scores exactly k goals), read off the scoreline matrix — 5 means "5 or more".
  const goalBuckets = ["0", "1", "2", "3", "4", "5+"];
  const sum = (xs: number[]) => xs.reduce((a, p) => a + p, 0);
  const bucketGoals = (byGoals: number[]) => goalBuckets.map((_, k) => (k < 5 ? byGoals[k] : sum(byGoals.slice(5))));
  const homeGoalDist = bucketGoals(match.matrix.map(sum));
  const awayGoalDist = bucketGoals(match.matrix[0].map((_, a) => sum(match.matrix.map((row) => row[a]))));

  // Cumulative points across each side's last 8 matches, then the model's expected points from this fixture as the dashed final step.
  const FORM_MATCHES = 8;
  const cumulativePoints = (team: string, expectedNext: number) => {
    const played = getRecentForm(data.matches, team, FORM_MATCHES).reverse();
    let total = 0;
    const values: number[] = played.map((m) => (total += m.result === "W" ? 3 : m.result === "D" ? 1 : 0));
    values.push(total + expectedNext);
    return values;
  };
  const homeXp = 3 * match.homeWin + match.draw;
  const awayXp = 3 * match.awayWin + match.draw;
  const homeCumulative = cumulativePoints(homeTeam.name, homeXp);
  const awayCumulative = cumulativePoints(awayTeam.name, awayXp);
  const formLabels = homeCumulative.map((_, i) => (i === homeCumulative.length - 1 ? "Next" : String(i + 1)));

  const homeRating = ratingFor(data.ratings, homeTeam.name);
  const awayRating = ratingFor(data.ratings, awayTeam.name);

  const h2hHomeWins = headToHead.matches.filter((m) => (m.home === homeTeam.name ? m.hg > m.ag : m.ag > m.hg)).length;
  const h2hAwayWins = headToHead.matches.filter((m) => (m.home === awayTeam.name ? m.hg > m.ag : m.ag > m.hg)).length;
  const h2hDraws = headToHead.matches.length - h2hHomeWins - h2hAwayWins;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="panel p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 text-right">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">{homeTeam.name}</h1>
            <p className="font-mono text-sm text-foreground-muted">Home, xG {goals.lambdaHome.toFixed(2)}</p>
            <div className="mt-2 flex justify-end">
              <FormStrip form={homeForm} />
            </div>
          </div>
          <div className="font-mono text-3xl font-bold text-foreground-muted sm:text-4xl">vs</div>
          <div className="flex-1 text-left">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">{awayTeam.name}</h1>
            <p className="font-mono text-sm text-foreground-muted">Away, xG {goals.lambdaAway.toFixed(2)}</p>
            <div className="mt-2 flex justify-start">
              <FormStrip form={awayForm} />
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center gap-3">
          <div className="rounded-xl bg-foreground/5 px-6 py-3 text-center">
            <p className="font-mono text-4xl font-bold">
              {match.mostLikelyScore.home}–{match.mostLikelyScore.away}
            </p>
            <p className="mt-1 text-xs text-foreground-muted">
              Most likely scoreline, {Math.round(match.mostLikelyScore.prob * 100)}%
            </p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="BTTS" value={`${Math.round(match.btts * 100)}%`} />
          <Stat label="Over 2.5 goals" value={`${Math.round(match.over25 * 100)}%`} />
          <Stat label={`${homeTeam.short} clean sheet`} value={`${Math.round(match.matrix.reduce((s, row) => s + row[0], 0) * 100)}%`} />
          <Stat label={`${awayTeam.short} clean sheet`} value={`${Math.round(match.matrix[0].reduce((s, p) => s + p, 0) * 100)}%`} />
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="panel p-6">
          <h2 className="font-display text-lg font-semibold">Result market</h2>
          <p className="mt-1 text-xs text-foreground-muted">Full-time result probabilities.</p>
          <div className="mt-4">
            <OutcomeMarket rows={matchOutcomeRows(match.homeWin, match.draw, match.awayWin, homeTeam.short, awayTeam.short)} />
          </div>
        </div>

        <div className="panel p-6">
          <h2 className="font-display text-lg font-semibold">Total goals market</h2>
          <p className="mt-1 text-xs text-foreground-muted">How many goals the match produces, in total.</p>
          <div className="mt-4">
            <OutcomeMarket rows={totalGoalsRows(match.matrix)} sorted={false} />
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ChartPanel icon={Goal} title="Goals distribution" subtitle="Chance each side scores exactly this many goals.">
          <ColumnChart
            categories={goalBuckets}
            series={[
              { name: homeTeam.short, color: HOME_COLOR, values: homeGoalDist.map((p) => p * 100) },
              { name: awayTeam.short, color: AWAY_COLOR, values: awayGoalDist.map((p) => p * 100) },
            ]}
            unit="%"
            yMax={50}
            ariaLabel={`Probability of ${homeTeam.name} and ${awayTeam.name} scoring each number of goals`}
          />
        </ChartPanel>

        <ChartPanel
          icon={Shield} title="Team strength going in"
          subtitle="Expected goals per game against a league-average side. Scoring above 1.00 is good; conceding above 1.00 is bad."
        >
          {homeRating.sampleWeight < 8 || awayRating.sampleWeight < 8 ? <p className="text-sm text-foreground-muted">Not available: one of these teams has too few top-flight results on record to measure.</p> : <ColumnChart
            categories={["Goals scored", "Goals conceded"]}
            series={[
              { name: `${homeTeam.short} (home)`, color: HOME_COLOR, values: [homeRating.attackHome, homeRating.defenceHome] },
              { name: `${awayTeam.short} (away)`, color: AWAY_COLOR, values: [awayRating.attackAway, awayRating.defenceAway] },
            ]}
            unit="×"
            decimals={2}
            reference={{ value: 1, label: "league avg" }}
            ariaLabel="Attack and defence strength of both teams relative to the league average"
          />}
        </ChartPanel>
      </div>

      <ChartPanel
        className="mt-6"
        icon={TrendingUp} title="Form and what's next"
        subtitle={`Running points over each side's last ${FORM_MATCHES} matches. The dashed step is the model's expected points from this fixture (3 × win + 1 × draw probability).`}
      >
        <TrendChart
          labels={formLabels}
          series={[
            { name: homeTeam.name, color: HOME_COLOR, values: homeCumulative },
            { name: awayTeam.name, color: AWAY_COLOR, values: awayCumulative },
          ]}
          projectedFrom={homeCumulative.length - 1}
          decimals={1}
          height={240}
          ariaLabel={`Running points for ${homeTeam.name} and ${awayTeam.name} with the predicted next result`}
        />
      </ChartPanel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="panel p-6">
          <h2 className="font-display text-lg font-semibold">Scoreline probabilities</h2>
          <p className="mt-1 text-xs text-foreground-muted">
            Every cell is P(this exact scoreline), from the Dixon-Coles adjusted Poisson model.
          </p>
          <div className="mt-4">
            <ScoreMatrix matrix={match.matrix} homeShort={homeTeam.short} awayShort={awayTeam.short} />
          </div>
        </div>

        <div className="panel p-6">
          <h2 className="font-display text-lg font-semibold">Head-to-head</h2>
          <p className="mt-1 text-xs text-foreground-muted">
            {headToHead.sampleSize > 0
              ? `${headToHead.sampleSize} meetings in the last ten seasons.`
              : "These teams haven't met in the last ten seasons."}
          </p>
          {headToHead.matches.length > 0 && (
            <div className="mt-4">
              <div
                className="flex h-5 gap-0.5"
                role="img"
                aria-label={`Last ${headToHead.matches.length} meetings: ${homeTeam.short} ${h2hHomeWins} wins, ${h2hDraws} draws, ${awayTeam.short} ${h2hAwayWins} wins`}
              >
                {[
                  { label: `${homeTeam.short} wins`, n: h2hHomeWins, color: HOME_COLOR },
                  { label: "Draws", n: h2hDraws, color: "var(--draw-color)" },
                  { label: `${awayTeam.short} wins`, n: h2hAwayWins, color: AWAY_COLOR },
                ]
                  .filter((s) => s.n > 0)
                  .map((s) => (
                    <div
                      key={s.label}
                      title={`${s.label}: ${s.n}`}
                      className="flex items-center justify-center rounded-[3px] text-[0.65rem] font-semibold text-ink"
                      style={{ flex: s.n, background: s.color }}
                    >
                      {s.n}
                    </div>
                  ))}
              </div>
              <p className="mt-1.5 flex justify-between font-mono text-[0.65rem] text-foreground-muted">
                <span>{homeTeam.short} wins</span>
                <span>Draws</span>
                <span>{awayTeam.short} wins</span>
              </p>
            </div>
          )}
          <ul className="mt-4 divide-y divide-panel-border">
            {headToHead.matches.map((m, i) => (
              <li key={i} className="flex items-center justify-between py-2 text-sm">
                <span className="text-foreground-muted">{m.date}</span>
                <span className="font-mono">
                  {m.home} {m.hg}–{m.ag} {m.away}
                </span>
              </li>
            ))}
            {headToHead.matches.length === 0 && (
              <li className="py-2 text-sm text-foreground-muted">No recent meetings on record.</li>
            )}
          </ul>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-panel-border bg-foreground/[0.03] p-3 text-center">
      <p className="font-mono text-xl font-bold text-accent">{value}</p>
      <p className="mt-1 text-[0.65rem] text-foreground-muted">{label}</p>
    </div>
  );
}
