// Everything that can be read off two goal expectations: scorelines and the markets built from them.

export const MAX_GOALS = 10;

function poisson(lambda: number): Float64Array {
  const p = new Float64Array(MAX_GOALS + 1);
  p[0] = Math.exp(-lambda);
  for (let k = 1; k <= MAX_GOALS; k++) p[k] = (p[k - 1] * lambda) / k;
  return p;
}

/** matrix[home][away], with the Dixon-Coles correction on the four low scores, summing to 1. */
export function scoreMatrix(lh: number, la: number, rho: number): number[][] {
  const ph = poisson(lh), pa = poisson(la);
  const m: number[][] = [];
  let total = 0;
  for (let h = 0; h <= MAX_GOALS; h++) {
    m[h] = [];
    for (let a = 0; a <= MAX_GOALS; a++) {
      let t = 1;
      if (h === 0 && a === 0) t = 1 - lh * la * rho;
      else if (h === 0 && a === 1) t = 1 + lh * rho;
      else if (h === 1 && a === 0) t = 1 + la * rho;
      else if (h === 1 && a === 1) t = 1 - rho;
      m[h][a] = Math.max(0, ph[h] * pa[a] * t);
      total += m[h][a];
    }
  }
  return m.map((r) => r.map((v) => v / total));
}

export function outcomes(m: number[][]): [number, number, number] {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) { if (i > j) h += m[i][j]; else if (i === j) d += m[i][j]; else a += m[i][j]; }
  return [h, d, a];
}

/** Rescales the win, draw and loss regions so the scorelines agree with a separately estimated 1X2. */
export function reconcile(m: number[][], target: [number, number, number]): number[][] {
  const now = outcomes(m);
  return m.map((r, i) => r.map((v, j) => { const k = i > j ? 0 : i === j ? 1 : 2; return now[k] > 0 ? (v * target[k]) / now[k] : 0; }));
}

export interface Scoreline { h: number; a: number; p: number }
export interface Markets {
  over: Record<"0.5" | "1.5" | "2.5" | "3.5" | "4.5", number>;
  btts: number;
  cleanSheet: { home: number; away: number };
  /** P(at least 1, 2, 3 goals) for each side. */
  atLeast: { home: [number, number, number]; away: [number, number, number] };
  scorelines: Scoreline[];
  expectedGoals: { home: number; away: number };
}

export function marketsFrom(m: number[][]): Markets {
  const total = new Float64Array(2 * MAX_GOALS + 1), home = new Float64Array(MAX_GOALS + 1), away = new Float64Array(MAX_GOALS + 1);
  let btts = 0;
  const scorelines: Scoreline[] = [];
  for (let h = 0; h <= MAX_GOALS; h++) for (let a = 0; a <= MAX_GOALS; a++) {
    const p = m[h][a];
    total[h + a] += p; home[h] += p; away[a] += p;
    if (h && a) btts += p;
    scorelines.push({ h, a, p });
  }
  scorelines.sort((x, y) => y.p - x.p);
  const tail = (d: Float64Array, from: number) => d.reduce((s, p, i) => (i >= from ? s + p : s), 0);
  const mean = (d: Float64Array) => d.reduce((s, p, i) => s + p * i, 0);
  return {
    over: { "0.5": tail(total, 1), "1.5": tail(total, 2), "2.5": tail(total, 3), "3.5": tail(total, 4), "4.5": tail(total, 5) },
    btts,
    cleanSheet: { home: away[0], away: home[0] },
    atLeast: { home: [tail(home, 1), tail(home, 2), tail(home, 3)], away: [tail(away, 1), tail(away, 2), tail(away, 3)] },
    scorelines: scorelines.slice(0, 8),
    expectedGoals: { home: mean(home), away: mean(away) },
  };
}

/** Small seeded generator, so the same inputs always give the same simulation. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export interface Interval { low: number; high: number }

/**
 * Monte Carlo over the uncertainty in the ratings themselves: draws many plausible pairs of goal
 * expectations and reports the middle 80% of the probabilities they imply. The spread is applied
 * around the published probabilities, on the log-odds scale.
 */
export function simulateUncertainty(lh: number, la: number, sh: number, sa: number, rho: number, published: [number, number, number], seed: number, draws = 400): { home: Interval; draw: Interval; away: Interval } {
  const r = rng(seed);
  const logit = (p: number) => Math.log(p / (1 - p));
  const base = outcomes(scoreMatrix(lh, la, rho)).map(logit);
  const samples: number[][] = [[], [], []];
  for (let i = 0; i < draws; i++) {
    const o = outcomes(scoreMatrix(lh * Math.exp(sh * normal(r)), la * Math.exp(sa * normal(r)), rho));
    for (let k = 0; k < 3; k++) samples[k].push(1 / (1 + Math.exp(-(logit(published[k]) + logit(o[k]) - base[k]))));
  }
  const band = (k: number): Interval => { const s = samples[k].sort((x, y) => x - y); return { low: s[Math.floor(draws * 0.1)], high: s[Math.floor(draws * 0.9)] }; };
  return { home: band(0), draw: band(1), away: band(2) };
}
