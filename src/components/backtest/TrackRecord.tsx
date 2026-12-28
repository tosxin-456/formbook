import Link from "@/components/layout/Link";
import { backtestSeason, getBacktestSeasons } from "@/lib/prediction/backtest";
import { TrendChart } from "@/components/charts/TrendChart";
import { AWAY_COLOR, HOME_COLOR } from "@/components/charts/theme";

/** The model's running accuracy over the most recent full season, against the "always pick the home win" baseline. */
export function TrackRecord() {
  const season = getBacktestSeasons()[0];
  const result = season ? backtestSeason(season) : null;
  if (!result) return null;

  const weeks = Object.keys(result.gameweeks)
    .map(Number)
    .sort((a, b) => a - b);

  let correct = 0;
  let homeWins = 0;
  let total = 0;
  const labels: string[] = [];
  const model: number[] = [];
  const baseline: number[] = [];
  for (const g of weeks) {
    for (const f of result.gameweeks[g]) {
      total++;
      if (f.correctResult) correct++;
      if (f.result === "H") homeWins++;
    }
    labels.push(`GW${g}`);
    model.push(Math.round((correct / total) * 1000) / 10);
    baseline.push(Math.round((homeWins / total) * 1000) / 10);
  }

  return (
    <div>
      <p className="mb-3 text-sm text-foreground-muted">
        Over {season}, called{" "}
        <span className="font-mono font-semibold text-foreground">{Math.round(result.accuracy.resultAccuracy * 100)}%</span> of{" "}
        {result.accuracy.fixturesCount} results correctly using only what was known before each gameweek.{" "}
        <Link href="/backtest" className="text-secondary hover:underline">
          Explore the backtest
        </Link>
      </p>
      <TrendChart
        labels={labels}
        series={[
          { name: "Formbook model", color: HOME_COLOR, values: model },
          { name: "Always pick home", color: AWAY_COLOR, values: baseline },
        ]}
        suffix="%"
        decimals={1}
        height={240}
        ariaLabel={`Cumulative result accuracy over ${season}: the model against always predicting a home win`}
      />
    </div>
  );
}
