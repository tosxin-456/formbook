import Link from "@/components/layout/Link";
import { NEGATIVE_COLOR } from "./theme";

export interface BarRow {
  label: string;
  value: number;
  /** Shown at the bar tip; defaults to the value with one decimal. */
  display?: string;
  color?: string;
  href?: string;
  /** Small muted text after the label, e.g. a team or fixture. */
  sublabel?: string;
  /** Marks a row the page is about, e.g. the player being viewed. */
  emphasis?: boolean;
  title?: string;
}

/**
 * A ranked horizontal bar chart. Bars grow from one baseline, cap at 20px, round only at the
 * data end, and carry their value at the tip. Negative values draw in the warning red.
 */
export function BarList({
  rows,
  max,
  labelWidth = "w-32 sm:w-40",
}: {
  rows: BarRow[];
  max?: number;
  labelWidth?: string;
}) {
  const scale = max ?? Math.max(...rows.map((r) => Math.abs(r.value)), 0.0001);

  return (
    <ul className="space-y-1">
      {rows.map((r, i) => {
        const pct = Math.min(Math.abs(r.value) / scale, 1) * 86;
        const color = r.value < 0 ? NEGATIVE_COLOR : (r.color ?? "var(--color-accent)");
        const display = r.display ?? `${r.value < 0 ? "−" : ""}${Math.abs(r.value).toFixed(1)}`;
        const inner = (
          <>
            <span className={`${labelWidth} shrink-0 truncate text-xs ${r.emphasis ? "font-semibold text-foreground" : "text-foreground-muted"}`}>
              {r.label}
              {r.sublabel && <span className="ml-1.5 text-[0.65rem] text-foreground-muted/70">{r.sublabel}</span>}
            </span>
            <span className="relative h-5 flex-1 border-l border-foreground-muted/40">
              <span
                className="absolute inset-y-0 left-0 rounded-r-[4px]"
                style={{ width: `${Math.max(pct, 0.8)}%`, background: color, opacity: r.emphasis === false ? 0.55 : 1 }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 font-mono text-xs font-semibold tabular-nums text-foreground"
                style={{ left: `calc(${Math.max(pct, 0.8)}% + 6px)` }}
              >
                {display}
              </span>
            </span>
          </>
        );
        const cls = `flex items-center gap-2 rounded-md px-1 py-0.5 ${r.href ? "transition-colors hover:bg-foreground/5" : ""}`;
        return (
          <li key={`${r.label}-${i}`} title={r.title}>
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
  );
}
