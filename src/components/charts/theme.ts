import type { PositionShort } from "@/lib/prediction/points";

// Home/away reuse the app's existing outcome colours. Position colours are
// ordered sky -> pink -> amber -> green: that order keeps every adjacent pair
// separable under colour-blind simulation (checked with the dataviz palette
// validator against the panel surface).
export const HOME_COLOR = "#34d399";
export const AWAY_COLOR = "#38bdf8";
export const DRAW_COLOR = "#94a3b8";
export const MUTED_COLOR = "#64748b";
export const NEGATIVE_COLOR = "#f87171";

export const POSITION_COLORS: Record<PositionShort, string> = {
  GKP: "#38bdf8",
  DEF: "#f472b6",
  MID: "#fbbf24",
  FWD: "#34d399",
};

export const POSITION_ORDER: PositionShort[] = ["GKP", "DEF", "MID", "FWD"];

export const SURFACE = "var(--panel)";

/** Round, human-friendly axis ticks that always cover [min, max]. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  const span = max - min || 1;
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step + 1e-9) * step;
  const ticks: number[] = [];
  let v = start;
  while (v < max - step * 1e-6) {
    ticks.push(Number(v.toFixed(10)));
    v += step;
  }
  ticks.push(Number(v.toFixed(10)));
  return ticks;
}

export function formatTick(v: number, ticks: number[]): string {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
  const decimals = step % 1 === 0 ? 0 : (step * 10) % 1 === 0 ? 1 : 2;
  return v.toFixed(decimals);
}
