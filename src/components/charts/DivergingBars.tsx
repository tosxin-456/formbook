import Link from "@/components/layout/Link";
import { AWAY_COLOR, HOME_COLOR } from "./theme";
import { ChartLegend } from "./ChartLegend";

export interface DivergingRow {
  home: string;
  away: string;
  homeValue: number;
  awayValue: number;
  href?: string;
}

/**
 * Home value grows left, away value grows right, from a shared centre line — one row per
 * fixture. Both sides share a single scale so lengths are directly comparable.
 */
export function DivergingBars({ rows, unit = "xG" }: { rows: DivergingRow[]; unit?: string }) {
  const max = Math.max(...rows.flatMap((r) => [r.homeValue, r.awayValue]), 0.0001);

  return (
    <div>
      <ChartLegend
        items={[
          { name: `Home ${unit}`, color: HOME_COLOR },
          { name: `Away ${unit}`, color: AWAY_COLOR },
        ]}
      />
      <ul className="space-y-1">
        {rows.map((r) => {
          const hp = (r.homeValue / max) * 78;
          const ap = (r.awayValue / max) * 78;
          const inner = (
            <>
              <span className="w-10 shrink-0 text-right font-mono text-xs text-foreground-muted">{r.home}</span>
              <span className="relative h-5 flex-1 border-r border-foreground-muted/40">
                <span className="absolute inset-y-0 right-0 rounded-l-[4px]" style={{ width: `${hp}%`, background: HOME_COLOR }} />
                <span
                  className="absolute top-1/2 -translate-y-1/2 font-mono text-xs font-semibold tabular-nums text-foreground"
                  style={{ right: `calc(${hp}% + 6px)` }}
                >
                  {r.homeValue.toFixed(2)}
                </span>
              </span>
              <span className="relative h-5 flex-1">
                <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${ap}%`, background: AWAY_COLOR }} />
                <span
                  className="absolute top-1/2 -translate-y-1/2 font-mono text-xs font-semibold tabular-nums text-foreground"
                  style={{ left: `calc(${ap}% + 6px)` }}
                >
                  {r.awayValue.toFixed(2)}
                </span>
              </span>
              <span className="w-10 shrink-0 font-mono text-xs text-foreground-muted">{r.away}</span>
            </>
          );
          const cls = `flex items-center gap-1.5 rounded-md px-1 py-0.5 ${r.href ? "transition-colors hover:bg-foreground/5" : ""}`;
          return (
            <li key={`${r.home}-${r.away}`} title={`${r.home} ${r.homeValue.toFixed(2)} – ${r.awayValue.toFixed(2)} ${r.away}`}>
              {r.href ? (
                <Link href={r.href} className={cls}>
                  {inner}
                </Link>
              ) : (
                <div className={cls}>{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
