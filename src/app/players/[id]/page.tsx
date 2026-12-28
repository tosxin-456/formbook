import { ChartLine, Percent, Star, Trophy } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "@/components/layout/Link";
import { predictPlayerNextFixture, getEngineData, getRecentForm, getPlayerGameweekHistory } from "@/lib/prediction/engine";
import { PlayerPhoto } from "@/components/layout/Crest";
import { FormStrip } from "@/components/predictions/FormStrip";
import { OutcomeMarket, matchOutcomeRows } from "@/components/predictions/OutcomeMarket";
import { TrendChart } from "@/components/charts/TrendChart";
import { BarList } from "@/components/charts/BarList";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { POSITION_COLORS } from "@/components/charts/theme";
import { getPositionRanking } from "@/lib/prediction/insights";

/** Kept, and read again from the Fantasy Premier League feed at most once a day. */
export const dynamic = "force-static";
export const revalidate = 86400;
export const generateStaticParams = () => [] as { id: string }[];

const BREAKDOWN_LABELS: Record<string, string> = {
  appearance: "Appearance",
  goals: "Goals",
  assists: "Assists",
  cleanSheet: "Clean sheet",
  goalsConceded: "Goals conceded",
  saves: "Saves",
  defensiveContribution: "Defensive contribution",
  bonus: "Bonus",
  cards: "Cards",
};

export default async function PlayerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const elementId = Number(id);
  if (!Number.isFinite(elementId)) notFound();

  const prediction = await predictPlayerNextFixture(elementId);
  if (!prediction) notFound();

  const { element, position, team, opponent, fixturePrediction, points } = prediction;

  const [data, gwHistory, ranking] = await Promise.all([
    getEngineData(),
    getPlayerGameweekHistory(elementId).catch(() => []),
    getPositionRanking(elementId).catch(() => null),
  ]);
  const form = getRecentForm(data.matches, team.name, 6);

  // Real gameweeks first, then the model's projection for the next one as the final (dashed) point.
  const nextLabel = fixturePrediction?.gameweek ? `GW${fixturePrediction.gameweek}` : "Next";
  const chartLabels = [...gwHistory.map((h) => `GW${h.round}`), ...(points ? [nextLabel] : [])];
  const pointsValues = [...gwHistory.map((h) => h.points), ...(points ? [points.totalPoints] : [])];
  const involvementValues = [
    ...gwHistory.map((h) => Math.round((h.expectedGoals + h.expectedAssists) * 100) / 100),
    ...(points ? [Math.round((points.expectedGoals + points.expectedAssists) * 100) / 100] : []),
  ];
  const projectedFrom = points ? gwHistory.length : undefined;

  // Poisson: chance of at least one event given the expected count.
  const atLeastOne = (expected: number) => 1 - Math.exp(-expected);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="panel flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex items-center gap-4">
          <PlayerPhoto code={element.code} name={element.web_name} size={88} />
          <div>
          <p className="font-mono text-xs text-foreground-muted">{position}</p>
          <h1 className="font-display text-3xl font-bold">{element.web_name}</h1>
          <p className="text-sm text-foreground-muted">
            {element.first_name} {element.second_name}, {team.name}, £{(element.now_cost / 10).toFixed(1)}m
          </p>
          <div className="mt-3">
            <FormStrip form={form} />
          </div>
          <Link href={`/players/compare?league=ENG1&q=${encodeURIComponent(element.web_name)}`} className="link mt-3 inline-block text-sm">Compare with other players</Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-6 font-mono">
          <Metric label="Total pts" value={element.total_points} />
          <Metric label="Form" value={element.form} />
          <Metric label="xG90" value={element.expected_goals_per_90.toFixed(2)} />
          <Metric label="xA90" value={element.expected_assists_per_90.toFixed(2)} />
        </div>
      </div>

      {chartLabels.length > 0 && (
        <section className="mt-6 grid gap-6 sm:grid-cols-2">
          <ChartPanel
            icon={Star} title="Points by gameweek"
            subtitle={points ? "Actual FPL points this season, and the model's prediction for the next fixture." : "Actual FPL points scored this season."}
          >
            <TrendChart
              labels={chartLabels}
              series={[{ name: "FPL points", color: "var(--color-accent)", values: pointsValues }]}
              projectedFrom={projectedFrom}
              decimals={1}
              ariaLabel={`${element.web_name} FPL points by gameweek with predicted next gameweek`}
            />
          </ChartPanel>
          <ChartPanel
            icon={ChartLine} title="xG + xA by gameweek"
            subtitle={points ? "Underlying goal involvement per match, and what the model expects next." : "Underlying goal involvement, per match."}
          >
            <TrendChart
              labels={chartLabels}
              series={[{ name: "xG + xA", color: "var(--color-secondary)", values: involvementValues }]}
              projectedFrom={projectedFrom}
              decimals={2}
              ariaLabel={`${element.web_name} expected goal involvement by gameweek with predicted next gameweek`}
            />
          </ChartPanel>
        </section>
      )}

      {!opponent || !fixturePrediction || !points ? (
        <p className="panel mt-6 p-6 text-sm text-foreground-muted">
          No upcoming fixture found for {team.name} to predict against yet.
        </p>
      ) : (
        <>
          <section className="panel mt-6 p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-foreground-muted">
                  Next match, {opponent.venue === "H" ? "at home to" : "away at"}
                </p>
                <h2 className="font-display text-xl font-semibold">{opponent.name}</h2>
              </div>
              <Link
                href={`/fixtures/${fixturePrediction.fixtureId}`}
                className="text-sm font-medium text-secondary hover:underline"
              >
                Full fixture breakdown
              </Link>
            </div>
            <div className="mt-4 flex items-center gap-6">
              <div className="font-mono text-3xl font-bold">
                {fixturePrediction.match.mostLikelyScore.home}–{fixturePrediction.match.mostLikelyScore.away}
              </div>
              <div className="flex-1">
                <OutcomeMarket
                  rows={matchOutcomeRows(
                    fixturePrediction.match.homeWin,
                    fixturePrediction.match.draw,
                    fixturePrediction.match.awayWin,
                    fixturePrediction.homeTeam.short,
                    fixturePrediction.awayTeam.short
                  )}
                />
              </div>
            </div>
          </section>

          <section className="panel mt-6 p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl font-semibold">Predicted FPL points</h2>
              <p className="font-mono text-3xl font-bold text-accent">{points.totalPoints}</p>
            </div>
            <p className="mt-1 text-xs text-foreground-muted">
              Expected minutes: {Math.round(points.expectedMinutes)}′. Expected goals:{" "}
              {points.expectedGoals.toFixed(2)}. Expected assists: {points.expectedAssists.toFixed(2)}. Clean
              sheet chance: {Math.round(points.cleanSheetProbability * 100)}%
            </p>

            <div className="mt-5 space-y-2">
              {Object.entries(points.breakdown).map(([key, value]) => (
                <BreakdownRow key={key} label={BREAKDOWN_LABELS[key] ?? key} value={value} />
              ))}
            </div>
          </section>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <ChartPanel icon={Percent} title="Chance of returning" subtitle="Probability of each event in the next fixture, from the expected counts above.">
              <BarList
                max={1}
                labelWidth="w-36"
                rows={[
                  { label: "Scores", value: atLeastOne(points.expectedGoals), display: `${Math.round(atLeastOne(points.expectedGoals) * 100)}%`, color: "var(--color-accent)" },
                  { label: "Assists", value: atLeastOne(points.expectedAssists), display: `${Math.round(atLeastOne(points.expectedAssists) * 100)}%`, color: "var(--color-secondary)" },
                  {
                    label: "Goal or assist",
                    value: atLeastOne(points.expectedGoals + points.expectedAssists),
                    display: `${Math.round(atLeastOne(points.expectedGoals + points.expectedAssists) * 100)}%`,
                    color: "var(--color-warning)",
                  },
                  ...(position !== "FWD"
                    ? [{ label: "Team clean sheet", value: points.cleanSheetProbability, display: `${Math.round(points.cleanSheetProbability * 100)}%`, color: "var(--color-draw)" }]
                    : []),
                ]}
              />
            </ChartPanel>

            {ranking && (
              <ChartPanel
                icon={Trophy} title={`Best ${position}s this gameweek`}
                subtitle={`Predicted points, top of the position. ${element.web_name} ranks #${ranking.rank} of ${ranking.outOf}.`}
              >
                <BarList
                  labelWidth="w-36"
                  rows={ranking.rows.map((r) => ({
                    label: r.element.web_name,
                    sublabel: r.team.short,
                    value: r.totalPoints,
                    display: r.totalPoints.toFixed(1),
                    color: POSITION_COLORS[r.position],
                    href: `/players/${r.element.id}`,
                    emphasis: r.element.id === elementId,
                  }))}
                />
              </ChartPanel>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="text-center">
      <p className="text-lg font-bold">{value}</p>
      <p className="text-[0.65rem] text-foreground-muted">{label}</p>
    </div>
  );
}

function BreakdownRow({ label, value }: { label: string; value: number }) {
  const positive = value >= 0;
  const width = Math.min(100, Math.abs(value) * 25);
  return (
    <div className="flex items-center gap-3">
      <span className="w-40 shrink-0 text-xs text-foreground-muted">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/5">
        <div
          className={`h-full ${positive ? "bg-accent" : "bg-danger"}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-xs">{value.toFixed(2)}</span>
    </div>
  );
}
