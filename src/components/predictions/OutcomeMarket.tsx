export interface MarketRow {
  label: string;
  prob: number;
  color?: string;
}

/** A Polymarket-style outcome list: one row per possible outcome, a filled bar, a % on the right. */
export function OutcomeMarket({ rows, sorted = true }: { rows: MarketRow[]; sorted?: boolean }) {
  const ordered = sorted ? [...rows].sort((a, b) => b.prob - a.prob) : rows;

  return (
    <div className="space-y-2">
      {ordered.map((r) => (
        <div key={r.label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 text-xs text-foreground-muted sm:w-32">{r.label}</span>
          <div className="relative h-6 flex-1 overflow-hidden rounded-md bg-foreground/5">
            <div
              className="absolute inset-y-0 left-0 rounded-md transition-[width]"
              style={{ width: `${Math.max(r.prob * 100, 2)}%`, background: r.color ?? "var(--color-accent)", opacity: 0.85 }}
            />
          </div>
          <span className="w-12 shrink-0 text-right font-mono text-sm font-bold tabular-nums">
            {Math.round(r.prob * 100)}%
          </span>
        </div>
      ))}
    </div>
  );
}

export function matchOutcomeRows(home: number, draw: number, away: number, homeLabel: string, awayLabel: string): MarketRow[] {
  return [
    { label: `${homeLabel} win`, prob: home, color: "var(--color-home)" },
    { label: "Draw", prob: draw, color: "var(--color-draw)" },
    { label: `${awayLabel} win`, prob: away, color: "var(--color-away)" },
  ];
}

/** Total-goals distribution, bucketed 0/1/2/3/4+, read off the scoreline matrix. */
export function totalGoalsRows(matrix: number[][]): MarketRow[] {
  const totals = [0, 0, 0, 0, 0]; // 0,1,2,3,4+
  for (let h = 0; h < matrix.length; h++) {
    for (let a = 0; a < matrix[h].length; a++) {
      const total = h + a;
      totals[Math.min(total, 4)] += matrix[h][a];
    }
  }
  return [
    { label: "0 goals", prob: totals[0] },
    { label: "1 goal", prob: totals[1] },
    { label: "2 goals", prob: totals[2] },
    { label: "3 goals", prob: totals[3] },
    { label: "4+ goals", prob: totals[4] },
  ];
}
