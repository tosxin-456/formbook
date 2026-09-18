import type { FixturePrediction } from "@/lib/prediction/engine";
import { AWAY_COLOR, DRAW_COLOR, HOME_COLOR } from "@/components/charts/theme";

/** Summed across every fixture: how many home wins, draws and away wins the model expects, plus total goals. */
export function GameweekOutlook({ fixtures }: { fixtures: FixturePrediction[] }) {
  if (fixtures.length === 0) return null;

  const homeWins = fixtures.reduce((s, f) => s + f.match.homeWin, 0);
  const draws = fixtures.reduce((s, f) => s + f.match.draw, 0);
  const awayWins = fixtures.reduce((s, f) => s + f.match.awayWin, 0);
  const goals = fixtures.reduce((s, f) => s + f.goals.lambdaHome + f.goals.lambdaAway, 0);
  const total = homeWins + draws + awayWins;

  const parts = [
    { label: "Home wins", value: homeWins, color: HOME_COLOR },
    { label: "Draws", value: draws, color: DRAW_COLOR },
    { label: "Away wins", value: awayWins, color: AWAY_COLOR },
  ];

  return (
    <div className="panel p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold sm:text-lg">Expected results across {fixtures.length} fixtures</h2>
          <p className="mt-1 text-xs text-foreground-muted">
            Every fixture&apos;s win/draw/win probabilities, added up — the model&apos;s picture of the whole round.
          </p>
        </div>
        <div className="text-right">
          <p className="font-mono text-2xl font-bold text-foreground">{goals.toFixed(1)}</p>
          <p className="text-[0.65rem] uppercase tracking-wide text-foreground-muted">Expected total goals</p>
        </div>
      </div>

      <div className="mt-4 flex h-6 gap-0.5" role="img" aria-label={parts.map((p) => `${p.label} ${p.value.toFixed(1)}`).join(", ")}>
        {parts.map((p, i) => (
          <div
            key={p.label}
            className={`flex items-center justify-center text-xs font-semibold text-background ${i === 0 ? "rounded-l-[4px]" : ""} ${
              i === parts.length - 1 ? "rounded-r-[4px]" : ""
            }`}
            style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
            title={`${p.label}: ${p.value.toFixed(1)} expected`}
          >
            {(p.value / total) * 100 > 12 ? p.value.toFixed(1) : ""}
          </div>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-foreground-muted">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} aria-hidden="true" />
            {p.label} <span className="font-mono text-foreground">{p.value.toFixed(1)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
