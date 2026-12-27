// The trainable models, written out in full because there is no dependable ML library for Node.
import { N_FEATURES, type Row } from "./features.ts";
import { rng } from "./markets.ts";

export type P3 = [number, number, number];

export function softmax(a: number, b: number, c: number): P3 {
  const m = Math.max(a, b, c), x = Math.exp(a - m), y = Math.exp(b - m), z = Math.exp(c - m), s = x + y + z;
  return [x / s, y / s, z / s];
}

// ---------- multinomial logistic regression ----------

export interface Logistic { cols: number[]; mean: number[]; sd: number[]; w: number[][] }

/** Full-batch Adam with ridge shrinkage. Missing values sit at the average. */
export function trainLogistic(rows: Row[], cols: number[], steps = 160, ridge = 2e-3): Logistic {
  const n = rows.length, d = cols.length;
  const mean = cols.map((c) => { let s = 0, k = 0; for (const r of rows) if (!Number.isNaN(r.x[c])) { s += r.x[c]; k++; } return k ? s / k : 0; });
  const sd = cols.map((c, i) => { let s = 0, k = 0; for (const r of rows) if (!Number.isNaN(r.x[c])) { s += (r.x[c] - mean[i]) ** 2; k++; } return Math.sqrt(k ? s / k : 1) || 1; });
  const X = new Float32Array(n * (d + 1));
  rows.forEach((r, i) => { X[i * (d + 1)] = 1; for (let j = 0; j < d; j++) { const v = r.x[cols[j]]; X[i * (d + 1) + j + 1] = Number.isNaN(v) ? 0 : (v - mean[j]) / sd[j]; } });
  const D = d + 1, w = new Float64Array(3 * D), g = new Float64Array(3 * D), m1 = new Float64Array(3 * D), m2 = new Float64Array(3 * D);
  for (let t = 1; t <= steps; t++) {
    g.fill(0);
    for (let i = 0; i < n; i++) {
      const o = i * D;
      let a = 0, b = 0, c = 0;
      for (let j = 0; j < D; j++) { const v = X[o + j]; a += w[j] * v; b += w[D + j] * v; c += w[2 * D + j] * v; }
      const p = softmax(a, b, c), y = rows[i].y;
      const ea = p[0] - (y === 0 ? 1 : 0), eb = p[1] - (y === 1 ? 1 : 0), ec = p[2] - (y === 2 ? 1 : 0);
      for (let j = 0; j < D; j++) { const v = X[o + j]; g[j] += ea * v; g[D + j] += eb * v; g[2 * D + j] += ec * v; }
    }
    const lr = 0.06 * Math.min(1, 2 * (1 - (t - 1) / steps));
    for (let k = 0; k < 3 * D; k++) {
      const gk = g[k] / n + (k % D ? ridge * w[k] : 0);
      m1[k] = 0.9 * m1[k] + 0.1 * gk; m2[k] = 0.999 * m2[k] + 0.001 * gk * gk;
      w[k] -= (lr * (m1[k] / (1 - 0.9 ** t))) / (Math.sqrt(m2[k] / (1 - 0.999 ** t)) + 1e-9);
    }
  }
  return { cols, mean, sd, w: [0, 1, 2].map((k) => Array.from(w.subarray(k * D, (k + 1) * D))) };
}

export function predictLogistic(m: Logistic, x: Float32Array): P3 {
  const s = [m.w[0][0], m.w[1][0], m.w[2][0]];
  for (let j = 0; j < m.cols.length; j++) {
    const v = x[m.cols[j]];
    if (Number.isNaN(v)) continue;
    const z = (v - m.mean[j]) / m.sd[j];
    s[0] += m.w[0][j + 1] * z; s[1] += m.w[1][j + 1] * z; s[2] += m.w[2][j + 1] * z;
  }
  return softmax(s[0], s[1], s[2]);
}

// ---------- decision trees on binned features ----------

const BINS = 48;
export interface Tree { f: number[]; t: number[]; l: number[]; r: number[]; v: number[][] }
export interface Binned { edges: number[][]; data: Uint8Array[]; n: number }

/** Bin 0 is "missing", so a tree can send unknown values either way. */
export function makeBins(rows: Row[], cols: number[], edges?: number[][]): Binned {
  const e = edges ?? cols.map((c) => {
    const step = Math.max(1, Math.floor(rows.length / 20000)), s: number[] = [];
    for (let i = 0; i < rows.length; i += step) if (!Number.isNaN(rows[i].x[c])) s.push(rows[i].x[c]);
    s.sort((a, b) => a - b);
    const out: number[] = [];
    for (let q = 1; q < BINS - 1; q++) { const v = s[Math.floor((q * s.length) / (BINS - 1))]; if (v !== undefined && v !== out[out.length - 1]) out.push(v); }
    return out;
  });
  const data = cols.map((c, k) => { const u = new Uint8Array(rows.length); for (let i = 0; i < rows.length; i++) u[i] = binOf(e[k], rows[i].x[c]); return u; });
  return { edges: e, data, n: rows.length };
}
function binOf(edges: number[], v: number): number {
  if (Number.isNaN(v)) return 0;
  let lo = 0, hi = edges.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (v <= edges[m]) hi = m; else lo = m + 1; }
  return lo + 1;
}

interface GrowOptions { depth: number; minLeaf: number; lambda: number; featureShare: number; random: () => number; scale: number }

/** Grows one tree with K outputs. Split quality is the summed squared gradient per output over the summed curvature. */
function grow(b: Binned, G: Float32Array[], H: Float32Array, idx: Int32Array, o: GrowOptions, gain: Float64Array): Tree {
  const K = G.length, nf = b.data.length;
  const tree: Tree = { f: [], t: [], l: [], r: [], v: [] };
  const tmp = new Int32Array(idx.length);
  const hg = new Float64Array(BINS * K), hh = new Float64Array(BINS), hc = new Int32Array(BINS), left = new Float64Array(K);
  const node = (from: number, to: number, depth: number): number => {
    const id = tree.f.length;
    const sum = new Float64Array(K);
    let sH = 0;
    for (let i = from; i < to; i++) { const r = idx[i]; for (let k = 0; k < K; k++) sum[k] += G[k][r]; sH += H[r]; }
    tree.f.push(-1); tree.t.push(0); tree.l.push(0); tree.r.push(0);
    tree.v.push(Array.from(sum, (s) => +((o.scale * s) / (sH + o.lambda)).toFixed(5)));
    if (depth >= o.depth || to - from < 2 * o.minLeaf) return id;
    let base = 0;
    for (let k = 0; k < K; k++) base += (sum[k] * sum[k]) / (sH + o.lambda);
    let best = 1e-6, bf = -1, bt = 0;
    for (let f = 0; f < nf; f++) {
      if (o.random() > o.featureShare) continue;
      hg.fill(0); hh.fill(0); hc.fill(0);
      const col = b.data[f];
      for (let i = from; i < to; i++) { const r = idx[i], q = col[r]; hc[q]++; hh[q] += H[r]; for (let k = 0; k < K; k++) hg[q * K + k] += G[k][r]; }
      left.fill(0);
      let lH = 0, lc = 0;
      const total = to - from;
      for (let q = 0; q < BINS - 1; q++) {
        lc += hc[q]; lH += hh[q];
        for (let k = 0; k < K; k++) left[k] += hg[q * K + k];
        if (!hc[q] || lc < o.minLeaf) continue;
        if (total - lc < o.minLeaf) break;
        let s = -base;
        for (let k = 0; k < K; k++) { const rk = sum[k] - left[k]; s += (left[k] * left[k]) / (lH + o.lambda) + (rk * rk) / (sH - lH + o.lambda); }
        if (s > best) { best = s; bf = f; bt = q; }
      }
    }
    if (bf < 0) return id;
    gain[bf] += best;
    const col = b.data[bf];
    let a = from, z = 0;
    for (let i = from; i < to; i++) { if (col[idx[i]] <= bt) idx[a++] = idx[i]; else tmp[z++] = idx[i]; }
    for (let i = 0; i < z; i++) idx[a + i] = tmp[i];
    tree.f[id] = bf; tree.t[id] = bt;
    tree.l[id] = node(from, a, depth + 1);
    tree.r[id] = node(a, to, depth + 1);
    return id;
  };
  node(0, idx.length, 0);
  return tree;
}
function leaf(t: Tree, bin: (f: number) => number): number[] {
  let i = 0;
  while (t.f[i] >= 0) i = bin(t.f[i]) <= t.t[i] ? t.l[i] : t.r[i];
  return t.v[i];
}
function sample(n: number, share: number, random: () => number, replace: boolean): Int32Array {
  const k = Math.floor(n * share), out = new Int32Array(k);
  if (replace) { for (let i = 0; i < k; i++) out[i] = Math.floor(random() * n); return out; }
  let c = 0;
  for (let i = 0; i < n && c < k; i++) if (random() < (k - c) / (n - i)) out[c++] = i;
  return out.subarray(0, c);
}

export interface Forest { cols: number[]; edges: number[][]; trees: Tree[]; importance: number[] }

export function trainForest(rows: Row[], cols: number[], nTrees = 80, depth = 9): Forest {
  const b = makeBins(rows, cols), random = rng(7), gain = new Float64Array(cols.length);
  const G = [0, 1, 2].map((k) => Float32Array.from(rows, (r) => (r.y === k ? 1 : 0)));
  const H = new Float32Array(rows.length).fill(1);
  const trees = Array.from({ length: nTrees }, () => grow(b, G, H, sample(rows.length, 0.5, random, true), { depth, minLeaf: 60, lambda: 0, featureShare: 0.33, random, scale: 1 }, gain));
  return { cols, edges: b.edges, trees, importance: Array.from(gain) };
}
export function predictForest(m: Forest, x: Float32Array): P3 {
  const bins = m.cols.map((c, k) => binOf(m.edges[k], x[c]));
  const s: P3 = [0, 0, 0];
  for (const t of m.trees) { const v = leaf(t, (f) => bins[f]); s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; }
  const z = s[0] + s[1] + s[2];
  return [s[0] / z, s[1] / z, s[2] / z];
}

export interface Boosted { kind: "outcome" | "goals"; cols: number[]; edges: number[][]; base: number[]; trees: Tree[]; importance: number[] }

export interface BoostOptions { rounds: number; rate: number; depth: number; /** Later matches used only to decide when to stop. */ holdout?: Row[] }

/** Gradient boosting: three-way outcome (softmax) or home and away goals (Poisson, starting from the Dixon-Coles expectation). */
export function trainBoosted(kind: Boosted["kind"], rows: Row[], cols: number[], o: BoostOptions): Boosted {
  const n = rows.length, K = kind === "outcome" ? 3 : 2, b = makeBins(rows, cols), random = rng(11), gain = new Float64Array(cols.length);
  const base = kind === "outcome" ? [0, 1, 2].map((k) => Math.log(rows.filter((r) => r.y === k).length / n)) : [0, 0];
  const start = (r: Row, k: number) => (kind === "outcome" ? base[k] : Math.log(k ? r.la : r.lh));
  const S = Array.from({ length: K }, (_, k) => Float32Array.from(rows, (r) => start(r, k)));
  const G = S.map(() => new Float32Array(n)), H = new Float32Array(n);
  const hold = o.holdout ?? [];
  const hb = makeBins(hold, cols, b.edges);
  const hs = Array.from({ length: K }, (_, k) => Float32Array.from(hold, (r) => start(r, k)));
  const trees: Tree[] = [];
  let best = Infinity, bestAt = 0;
  for (let t = 0; t < o.rounds; t++) {
    for (let i = 0; i < n; i++) {
      if (kind === "outcome") {
        const p = softmax(S[0][i], S[1][i], S[2][i]);
        for (let k = 0; k < 3; k++) G[k][i] = (rows[i].y === k ? 1 : 0) - p[k];
        H[i] = (p[0] * (1 - p[0]) + p[1] * (1 - p[1]) + p[2] * (1 - p[2])) / 3;
      } else {
        const a = Math.exp(S[0][i]), c = Math.exp(S[1][i]);
        G[0][i] = rows[i].hg - a; G[1][i] = rows[i].ag - c; H[i] = (a + c) / 2;
      }
    }
    const tree = grow(b, G, H, sample(n, 0.5, random, false), { depth: o.depth, minLeaf: 150, lambda: 20, featureShare: 0.5, random, scale: o.rate }, gain);
    trees.push(tree);
    for (let i = 0; i < n; i++) { const v = leaf(tree, (f) => b.data[f][i]); for (let k = 0; k < K; k++) S[k][i] += v[k]; }
    if (hold.length) {
      let loss = 0;
      for (let i = 0; i < hold.length; i++) {
        const v = leaf(tree, (f) => hb.data[f][i]);
        for (let k = 0; k < K; k++) hs[k][i] += v[k];
        if (kind === "outcome") loss -= Math.log(softmax(hs[0][i], hs[1][i], hs[2][i])[hold[i].y]);
        else loss += Math.exp(hs[0][i]) - hold[i].hg * hs[0][i] + Math.exp(hs[1][i]) - hold[i].ag * hs[1][i];
      }
      if (loss < best - 1e-4) { best = loss; bestAt = t + 1; } else if (t + 1 - bestAt >= 25) break;
    }
  }
  return { kind, cols, edges: b.edges, base, trees: hold.length ? trees.slice(0, Math.max(1, bestAt)) : trees, importance: Array.from(gain) };
}
function boostedScores(m: Boosted, r: { x: Float32Array; lh: number; la: number }): number[] {
  const bins = m.cols.map((c, k) => binOf(m.edges[k], r.x[c]));
  const s = m.kind === "outcome" ? [...m.base] : [Math.log(r.lh), Math.log(r.la)];
  for (const t of m.trees) { const v = leaf(t, (f) => bins[f]); for (let k = 0; k < s.length; k++) s[k] += v[k]; }
  return s;
}
export function predictOutcome(m: Boosted, r: { x: Float32Array; lh: number; la: number }): P3 { const s = boostedScores(m, r); return softmax(s[0], s[1], s[2]); }
export function predictGoals(m: Boosted, r: { x: Float32Array; lh: number; la: number }): [number, number] {
  const s = boostedScores(m, r);
  return [Math.min(6, Math.max(0.1, Math.exp(s[0]))), Math.min(6, Math.max(0.1, Math.exp(s[1])))];
}
export const allColumns = () => Array.from({ length: N_FEATURES }, (_, i) => i);
