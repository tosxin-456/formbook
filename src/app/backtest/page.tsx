import { getBacktestSeasons } from "@/lib/prediction/backtest";
import { BacktestExplorer } from "@/components/backtest/BacktestExplorer";

export const metadata = { title: "Backtest — Formbook" };

export default function BacktestPage() {
  const seasons = getBacktestSeasons();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Backtest</h1>
      <p className="mt-2 max-w-2xl text-sm text-foreground-muted">
        Pick a past season and gameweek to see what the model would have predicted — rebuilt using only
        the data that actually existed at that point in time, then checked against what really happened.
        This is how you tell if it&apos;s any good.
      </p>

      <div className="mt-8">
        <BacktestExplorer initialSeasons={seasons} />
      </div>
    </main>
  );
}
