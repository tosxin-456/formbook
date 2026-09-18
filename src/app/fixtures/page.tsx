import { getUpcomingFixturePredictions } from "@/lib/prediction/engine";
import { FixtureCard } from "@/components/predictions/FixtureCard";
import { FixtureConfidence } from "@/components/predictions/FixtureConfidence";
import { FixtureXgChart } from "@/components/predictions/FixtureXgChart";
import { GameweekOutlook } from "@/components/predictions/GameweekOutlook";
import { ChartPanel } from "@/components/charts/ChartPanel";

export const metadata = { title: "Fixture predictions — Formbook" };

export default async function FixturesPage() {
  const fixtures = await getUpcomingFixturePredictions(20);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Fixture predictions</h1>
      <p className="mt-2 max-w-2xl text-sm text-foreground-muted">
        Every upcoming Premier League fixture, scored by the same Dixon-Coles model — team strength
        from ten seasons of results, blended with this season&apos;s live form and head-to-head history.
      </p>

      {fixtures.length === 0 ? (
        <p className="panel mt-8 p-6 text-sm text-foreground-muted">No upcoming fixtures found.</p>
      ) : (
        <>
          <div className="mt-8 space-y-4">
            <GameweekOutlook fixtures={fixtures} />
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartPanel title="Expected goals, fixture by fixture" subtitle="How many goals the model expects each side to score.">
                <FixtureXgChart fixtures={fixtures} />
              </ChartPanel>
              <ChartPanel
                title="How sure is the model?"
                subtitle="Each fixture's most likely outcome and its probability — long bars are confident calls, short bars are close ones."
              >
                <FixtureConfidence fixtures={fixtures} />
              </ChartPanel>
            </div>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fixtures.map((f) => (
              <FixtureCard key={f.fixtureId} prediction={f} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
