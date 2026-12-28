import Link from "@/components/layout/Link";
import type { FixturePrediction } from "@/lib/prediction/engine";
import { OutcomeBar } from "./ProbabilityBar";

function formatKickoff(iso: string | null): string {
  if (!iso) return "Kickoff TBC";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function FixtureCard({ prediction, compact = false }: { prediction: FixturePrediction; compact?: boolean }) {
  const { homeTeam, awayTeam, match, goals, kickoff, headToHead } = prediction;

  return (
    <div className="panel flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex items-center justify-between text-xs text-foreground-muted">
        <span className="font-mono">{formatKickoff(kickoff)}</span>
        {headToHead.sampleSize > 0 && (
          <span className="font-mono">{headToHead.sampleSize} meetings on record</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 text-right">
          <p className="font-display text-base font-semibold sm:text-lg">{homeTeam.name}</p>
          <p className="font-mono text-xs text-foreground-muted">
            xG {goals.lambdaHome.toFixed(2)}
          </p>
        </div>

        <div className="flex flex-col items-center gap-1 px-2">
          <div className="font-mono text-2xl font-bold tracking-tight sm:text-3xl">
            {match.mostLikelyScore.home}
            <span className="text-foreground-muted"> – </span>
            {match.mostLikelyScore.away}
          </div>
          <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[0.65rem] font-medium text-accent">
            {Math.round(match.mostLikelyScore.prob * 100)}% likely score
          </span>
        </div>

        <div className="flex-1 text-left">
          <p className="font-display text-base font-semibold sm:text-lg">{awayTeam.name}</p>
          <p className="font-mono text-xs text-foreground-muted">
            xG {goals.lambdaAway.toFixed(2)}
          </p>
        </div>
      </div>

      <OutcomeBar
        home={match.homeWin}
        draw={match.draw}
        away={match.awayWin}
        homeLabel={homeTeam.short}
        awayLabel={awayTeam.short}
      />

      {!compact && (
        <div className="grid grid-cols-3 gap-2 border-t border-panel-border pt-3 text-center font-mono text-[0.7rem] text-foreground-muted">
          <div>
            <p className="text-foreground">{Math.round(match.btts * 100)}%</p>
            <p>BTTS</p>
          </div>
          <div>
            <p className="text-foreground">{Math.round(match.over25 * 100)}%</p>
            <p>Over 2.5</p>
          </div>
          <div>
            <p className="text-foreground">
              {prediction.match.topScorelines[1]?.home}-{prediction.match.topScorelines[1]?.away}
            </p>
            <p>2nd likely</p>
          </div>
        </div>
      )}

      <Link
        href={`/fixtures/${prediction.fixtureId}`}
        className="text-center text-xs font-medium text-secondary hover:underline"
      >
        Full breakdown
      </Link>
    </div>
  );
}
