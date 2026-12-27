// Turns season totals into percentiles and a score out of 100. Pure: no database, so the rules can be tested.
import type { Role } from "../squadRoles.ts";
import { MODELS, modelOf, PROFILE, REPEATS, STAT, UNRECORDED, type Model, type Part, type Totals, type Weights } from "./metrics.ts";

export interface Person { id: number; role: Role; totals: Totals }
export interface Mark { value: number; pct: number }
export interface PartScore { name: string; weight: number; score: number | null; stats: { id: string; share: number; pct: number | null }[] }
export interface Scored {
  marks: Record<string, Mark>;
  /** Null when too little of the position's work is on record. */
  score: number | null; rank: number | null; percentile: number | null; of: number;
  /** Share of the model's weight that could be measured, 0 to 1. */
  coverage: number;
  /** Share of everything asked for in this position that is on record, 0 to 1. */
  completeness: number; recorded: string[]; missing: string[];
  /** How far his numbers can be trusted given the minutes behind them, 0 to 1. */
  trust: number; parts: PartScore[];
}

/** Below this share of the model there is no score: half a picture isn't a rating. */
export const MIN_COVERAGE = 0.7;
export const MIN_PEERS = 15;
/** Minutes of average play mixed in with a player's own, used where the data can't say how many are needed. */
export const DEFAULT_STEADY = 900;
export type Steady = Partial<Record<Model, Record<string, number>>>;

/** Pulls a figure towards the position's average when few minutes stand behind it, so a hot streak can't outrank a season. */
export const steadied = (value: number, mean: number, minutes: number, k: number): number => (minutes * value + k * mean) / (minutes + k);

const weighted = (list: { v: number; w: number }[]) => { const w = list.reduce((s, x) => s + x.w, 0); return w > 0 ? list.reduce((s, x) => s + x.v * x.w, 0) / w : 0; };

/** Correlates a figure between two halves of each player's matches, and works out how many minutes it takes to settle down. */
export function learnSteady(halves: { role: Role; a: Totals; b: Totals }[]): Steady {
  const out: Steady = {};
  for (const m of MODELS) {
    const group = halves.filter((h) => modelOf(h.role) === m.id), k: Record<string, number> = {};
    for (const id of PROFILE[m.id]) {
      const pairs = group.flatMap((h) => { const x = STAT.get(id)!.from(h.a), y = STAT.get(id)!.from(h.b); return x == null || y == null ? [] : [{ x, y, m: (h.a.minutes + h.b.minutes) / 2 }]; });
      if (pairs.length < 40) continue;
      const r = correlation(pairs.map((p) => p.x), pairs.map((p) => p.y)), half = pairs.reduce((s, p) => s + p.m, 0) / pairs.length;
      k[id] = Math.round(Math.min(6000, Math.max(200, (half * (1 - r)) / Math.max(0.02, r))));
    }
    out[m.id] = k;
  }
  return out;
}
export function correlation(x: number[], y: number[]): number {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < n; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; yy += (y[i] - my) ** 2; }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}

/** Scores everyone in one competition against others in the same position. */
export function scorePool(people: Person[], weights: Weights, steady: Steady = {}): Map<Person, Scored> {
  const out = new Map<Person, Scored>();
  for (const m of MODELS) {
    const group = people.filter((p) => modelOf(p.role) === m.id);
    if (!group.length) continue;
    const ids = [...new Set([...PROFILE[m.id], ...weights[m.id].flatMap((p) => p.stats.map(([id]) => id))])], marks = new Map<Person, Record<string, Mark>>(group.map((p) => [p, {}]));
    for (const id of ids) {
      const stat = STAT.get(id)!, got = group.flatMap((p) => { const v = stat.from(p.totals); return v == null || !Number.isFinite(v) ? [] : [{ p, v }]; });
      if (!got.length) continue;
      const mean = weighted(got.map((g) => ({ v: g.v, w: g.p.totals.minutes }))), k = steady[m.id]?.[id] ?? DEFAULT_STEADY, vals = got.map((g) => ({ ...g, s: steadied(g.v, mean, g.p.totals.minutes, k) }));
      const sorted = vals.map((x) => x.s).sort((a, b) => a - b), below = (v: number) => { let lo = 0, hi = sorted.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; } return lo; };
      for (const x of vals) {
        const lo = below(x.s), hi = below(x.s + 1e-12), raw = (100 * (lo + (Math.max(hi, lo + 1) - lo) / 2)) / sorted.length;
        marks.get(x.p)![id] = { value: x.v, pct: stat.low ? 100 - raw : raw };
      }
    }
    const enough = group.length >= MIN_PEERS, rows = group.map((p) => {
      const mk = marks.get(p)!, parts = weights[m.id].map((g) => partScore(g, mk)), have = weights[m.id].map((g) => { const t = g.stats.reduce((s, [, w]) => s + w, 0); return t ? (g.weight * g.stats.filter(([id]) => mk[id]).reduce((s, [, w]) => s + w, 0)) / t : 0; });
      const all = weights[m.id].reduce((s, g) => s + g.weight, 0) || 1, coverage = have.reduce((a, b) => a + b, 0) / all;
      const score = enough && coverage >= MIN_COVERAGE ? weighted(parts.map((x, i) => ({ v: x.score ?? 0, w: x.score == null ? 0 : have[i] }))) : null;
      // Figures only one kind of provider records stand in for the usual ones, so they aren't missing when the usual one is there.
      const wanted = PROFILE[m.id].filter((id) => !STANDINS.has(id)), recorded = wanted.filter((id) => mk[id]), ks = weights[m.id].flatMap((g) => g.stats.filter(([id]) => mk[id]).map(([id, w]) => ({ v: steady[m.id]?.[id] ?? DEFAULT_STEADY, w: w * g.weight })));
      return { p, mk, parts, coverage, score, recorded, missing: [...wanted.filter((id) => !mk[id]).map((id) => STAT.get(id)!.name), ...UNRECORDED[m.id]], completeness: recorded.length / (wanted.length + UNRECORDED[m.id].length), trust: ks.length ? Math.min(ceiling(m.id), p.totals.minutes / (p.totals.minutes + weighted(ks))) : 0 };
    });
    const ranked = rows.filter((r) => r.score != null).sort((a, b) => b.score! - a.score! || b.p.totals.minutes - a.p.totals.minutes), place = new Map(ranked.map((r, i) => [r.p, i + 1]));
    for (const r of rows) { const rank = place.get(r.p) ?? null; out.set(r.p, { marks: r.mk, score: r.score, rank, of: ranked.length, percentile: rank == null ? null : Math.round((100 * (ranked.length - rank + 0.5)) / ranked.length), coverage: r.coverage, completeness: r.completeness, recorded: r.recorded, missing: r.missing, trust: r.trust, parts: r.parts }); }
  }
  return out;
}
const STANDINS = new Set(["allGoals", "allXg", "tackles", "allRecoveries", "defActions", "teamPrevented"]);
function partScore(g: Part, mk: Record<string, Mark>): PartScore {
  const got = g.stats.filter(([id]) => mk[id]);
  return { name: g.name, weight: g.weight, score: got.length ? weighted(got.map(([id, w]) => ({ v: mk[id].pct, w }))) : null, stats: g.stats.map(([id, share]) => ({ id, share, pct: mk[id]?.pct ?? null })) };
}

/** However many minutes someone has, a score that doesn't repeat can't be trusted far, and one that couldn't be tested can't be trusted fully. */
const ceiling = (m: Model) => (REPEATS[m] == null ? 0.64 : REPEATS[m]! < 0.3 ? 0.44 : 1);
export const trustWord = (t: number): "High" | "Medium" | "Low" => (t >= 0.65 ? "High" : t >= 0.45 ? "Medium" : "Low");

/** Checks edited weights before they are saved. Returns what is wrong, or null. */
export function checkWeights(w: unknown): string | null {
  if (!w || typeof w !== "object") return "The weights are missing.";
  for (const m of MODELS) {
    const parts = (w as Record<string, unknown>)[m.id];
    if (!Array.isArray(parts) || !parts.length || parts.length > 15) return `${m.plural} need between 1 and 15 parts.`;
    let sum = 0;
    for (const p of parts as Part[]) {
      if (typeof p?.name !== "string" || !p.name || p.name.length > 60 || typeof p.weight !== "number" || !(p.weight >= 0 && p.weight <= 100) || !Array.isArray(p.stats) || !p.stats.length) return `A part of the ${m.name.toLowerCase()} model isn't filled in properly.`;
      for (const x of p.stats) if (!Array.isArray(x) || !STAT.has(x[0]) || typeof x[1] !== "number" || !(x[1] > 0 && x[1] <= 1)) return `"${p.name}" uses a figure that doesn't exist.`;
      sum += p.weight;
    }
    if (Math.abs(sum - 100) > 0.01) return `${m.plural}: the weights add up to ${sum}, not 100.`;
  }
  return null;
}
