import type { P3 } from "./learners.ts";

export interface Scores { n: number; logLoss: number; brier: number; rps: number; accuracy: number }
const EPS = 1e-9;

export function score3(ps: P3[], ys: number[]): Scores {
  let ll = 0, br = 0, rps = 0, hit = 0;
  ps.forEach((p, i) => {
    const y = ys[i];
    ll -= Math.log(Math.max(EPS, p[y]));
    for (let k = 0; k < 3; k++) br += (p[k] - (k === y ? 1 : 0)) ** 2;
    const c1 = p[0] - (y === 0 ? 1 : 0), c2 = p[0] + p[1] - (y <= 1 ? 1 : 0);
    rps += (c1 * c1 + c2 * c2) / 2;
    if (p[0] >= p[1] && p[0] >= p[2] ? y === 0 : p[2] >= p[1] ? y === 2 : y === 1) hit++;
  });
  const n = ps.length || 1;
  return { n: ps.length, logLoss: ll / n, brier: br / n, rps: rps / n, accuracy: hit / n };
}

export function binaryScores(ps: number[], ys: boolean[]): { n: number; logLoss: number; brier: number; accuracy: number; baseLogLoss: number } {
  const n = ps.length || 1, rate = Math.min(1 - 1e-6, Math.max(1e-6, ys.filter(Boolean).length / n));
  let ll = 0, br = 0, hit = 0;
  ps.forEach((p, i) => { ll -= Math.log(Math.max(EPS, ys[i] ? p : 1 - p)); br += (p - (ys[i] ? 1 : 0)) ** 2; if (p >= 0.5 === ys[i]) hit++; });
  return { n: ps.length, logLoss: ll / n, brier: br / n, accuracy: hit / n, baseLogLoss: -(rate * Math.log(rate) + (1 - rate) * Math.log(1 - rate)) };
}

export interface Bin { from: number; to: number; n: number; said: number; happened: number }
export function calibration(pairs: [number, boolean][], width = 0.1): { bins: Bin[]; error: number } {
  const k = Math.round(1 / width), acc = Array.from({ length: k }, () => ({ s: 0, h: 0, n: 0 }));
  for (const [p, y] of pairs) { const b = acc[Math.min(k - 1, Math.floor(p / width))]; b.s += p; b.h += y ? 1 : 0; b.n++; }
  const bins = acc.map((b, i) => ({ from: i * width, to: (i + 1) * width, n: b.n, said: b.n ? b.s / b.n : 0, happened: b.n ? b.h / b.n : 0 })).filter((b) => b.n > 0);
  const total = pairs.length || 1;
  return { bins, error: bins.reduce((s, b) => s + (b.n / total) * Math.abs(b.said - b.happened), 0) };
}

/** Lower end of a 95% interval for a hit rate: what the record supports, not what it averaged. */
export function wilsonLow(hits: number, n: number): number {
  if (!n) return 0;
  const z = 1.96, p = hits / n, d = 1 + (z * z) / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
}

/** Strips the bookmaker's margin by the power method, which takes more from outsiders than from favourites. */
export function fairOdds(odds: number[]): number[] {
  const q = odds.map((o) => 1 / o);
  let lo = 0.5, hi = 2;
  for (let i = 0; i < 50; i++) { const k = (lo + hi) / 2; if (q.reduce((s, v) => s + v ** k, 0) > 1) lo = k; else hi = k; }
  const k = (lo + hi) / 2, p = q.map((v) => v ** k), s = p.reduce((a, b) => a + b, 0);
  return p.map((v) => v / s);
}
