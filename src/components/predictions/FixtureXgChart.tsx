import type { FixturePrediction } from "@/lib/prediction/engine";
import { DivergingBars } from "@/components/charts/DivergingBars";

/** Expected goals for both sides of every fixture, on one shared scale. */
export function FixtureXgChart({ fixtures }: { fixtures: FixturePrediction[] }) {
  return (
    <DivergingBars
      rows={fixtures.map((f) => ({
        home: f.homeTeam.short,
        away: f.awayTeam.short,
        homeValue: f.goals.lambdaHome,
        awayValue: f.goals.lambdaAway,
        href: `/fixtures/${f.fixtureId}`,
      }))}
    />
  );
}
