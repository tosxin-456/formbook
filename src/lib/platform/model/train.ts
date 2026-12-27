// Trains, compares and scores the models on seasons they never saw, then refits the winners for live use.
import { transaction, type Db } from "../db.ts";
import { COMPETITION_BY_ID } from "../registry.ts";
import { buildDataset, DEFAULT_HYPER, F, FEATURES, loadMatches, type FeatureGroup, type Row } from "./features.ts";
import { allColumns, predictForest, predictGoals, predictLogistic, predictOutcome, softmax, trainBoosted, trainForest, trainLogistic, type Boosted, type Forest, type Logistic, type P3 } from "./learners.ts";
import { marketsFrom, outcomes, reconcile, scoreMatrix } from "./markets.ts";
import { binaryScores, calibration, fairOdds, score3, wilsonLow, type Bin, type Scores } from "./metrics.ts";

/** Chronological and non-overlapping: fit, then stop/tune, then weigh the models, then score. */
export const SPLITS = { train: "2011-07-01", tune: "2022-07-01", blend: "2023-07-01", test: "2024-07-01" };

export const MODEL_IDS = ["elo", "dixon-coles", "logistic", "forest", "boosted"] as const;
export type ModelId = (typeof MODEL_IDS)[number];

export interface Artifact {
  id: string;
  rho: number;
  columns: number[];
  eloModel: Logistic; logistic: Logistic; forest: Forest; boosted: Boosted; goals: Boosted;
  weights: Record<ModelId, number>;
  /** Share of the boosted goal model in the final expectations; the rest is Dixon-Coles. */
  goalBlend: number;
  /** Recent scoring level against the model's: corrects for leagues drifting to more or fewer goals. */
  goalScale: number;
  halfShare: Record<string, number>;
  means: (number | null)[];
  totalQuantiles: [number, number];
  strong: Report["strong"];
}

export interface Report {
  id: string;
  splits: typeof SPLITS & { end: string; counts: Record<string, number> };
  rho: number;
  models: { id: string; label: string; blend: Scores | null; test: Scores; weight: number | null; kept: boolean }[];
  ensembleVsBest: { best: string; diff: number; low: number; high: number };
  market: { n: number; model: Scores; market: Scores } | null;
  ablation: { group: string; without: number; delta: number; kept: boolean }[];
  goals: { id: string; ou25: number; deviance: number }[];
  goalBlend: number;
  /** Whether the trailing 12-month scoring correction helped in the blend season, and its current size. */
  goalDrift: { used: boolean; scale: number };
  markets: { id: string; label: string; n: number; logLoss: number; baseLogLoss: number; brier: number; accuracy: number; calibrationError: number; bins: Bin[] }[];
  outcomeBins: Bin[]; calibrationError: number;
  scoreline: { exact: number; top3: number; n: number; alwaysOneOne: number };
  competitions: { id: string; name: string; n: number; logLoss: number; baseLogLoss: number; accuracy: number; calibrationError: number }[];
  months: { month: string; n: number; logLoss: number; accuracy: number }[];
  confidence: { label: string; n: number; logLoss: number; accuracy: number; calibrationError: number }[];
  strong: { outcome: "home" | "away" | "over" | "under" | "btts"; from: number; n: number; hits: number; low: number }[];
  value: { edge: string; bets: number; staked: number; returned: number; roi: number; roiLow: number; roiHigh: number }[];
  importance: { feature: string; group: string; share: number }[];
}

const LABELS: Record<string, string> = { elo: "Elo ratings", "dixon-coles": "Dixon-Coles", logistic: "Logistic regression", forest: "Random forest", boosted: "Gradient boosting" };
const known = (r: Row) => r.y >= 0;
const ys = (rows: Row[]) => rows.map((r) => r.y);

/** Weighted geometric mean. Weights needn't add to 1: their sum sharpens or softens, which is the calibration step. */
export function pool(ps: P3[], w: number[]): P3 {
  const s = [0, 0, 0];
  ps.forEach((p, m) => { for (let k = 0; k < 3; k++) s[k] += w[m] * Math.log(Math.max(1e-6, p[k])); });
  return softmax(s[0], s[1], s[2]);
}

export function fitWeights(preds: P3[][], y: number[]): number[] {
  const M = preds.length, logs = preds.map((m) => m.map((p) => p.map((v) => Math.log(Math.max(1e-6, v)))));
  let w = new Array<number>(M).fill(1 / M);
  const loss = (v: number[]) => {
    let t = 0;
    for (let i = 0; i < y.length; i++) { let a = 0, b = 0, c = 0; for (let m = 0; m < M; m++) { a += v[m] * logs[m][i][0]; b += v[m] * logs[m][i][1]; c += v[m] * logs[m][i][2]; } t -= Math.log(softmax(a, b, c)[y[i]]); }
    return t / y.length;
  };
  let best = loss(w);
  for (let step = 0.2; step > 0.01; step /= 2) for (let pass = 0; pass < 4; pass++) for (let m = 0; m < M; m++) for (const d of [step, -step]) {
    const v = [...w]; v[m] = Math.max(0, v[m] + d);
    const l = loss(v);
    if (l < best - 1e-7) { best = l; w = v; }
  }
  return w.map((v) => (v < 0.03 ? 0 : +v.toFixed(3)));
}

function fitRho(rows: Row[]): number {
  let best = Infinity, rho = 0;
  for (let q = -0.16; q <= 0.041; q += 0.02) {
    let t = 0;
    for (const r of rows) {
      if (r.hg > 1 || r.ag > 1) { t -= Math.log(1); continue; }
      const c = r.hg === 0 && r.ag === 0 ? 1 - r.lh * r.la * q : r.hg === 0 ? 1 + r.lh * q : r.ag === 0 ? 1 + r.la * q : 1 - q;
      t -= Math.log(Math.max(1e-6, c));
    }
    if (t < best) { best = t; rho = +q.toFixed(2); }
  }
  return rho;
}

export function blendGoals(r: { lh: number; la: number }, g: [number, number], share: number): [number, number] {
  return [Math.exp((1 - share) * Math.log(r.lh) + share * Math.log(g[0])), Math.exp((1 - share) * Math.log(r.la) + share * Math.log(g[1]))];
}

/** For each row, goals scored against goals expected over the previous year. Only earlier days count. Rows must be in date order. */
export function trailingScale(rows: { date: string; hg: number; ag: number }[], expected: number[], days = 365): number[] {
  const at = rows.map((r) => Date.parse(r.date) / 86_400_000), out: number[] = [];
  let lo = 0, hi = 0, goals = 0, said = 0;
  for (let i = 0; i < rows.length; i++) {
    while (at[hi] < at[i]) { goals += rows[hi].hg + rows[hi].ag; said += expected[hi]; hi++; }
    while (at[lo] < at[i] - days) { goals -= rows[lo].hg + rows[lo].ag; said -= expected[lo]; lo++; }
    out.push((goals + 2000) / (said + 2000)); // pulled towards 1 until there are plenty of matches
  }
  return out;
}

export function spread(ps: P3[]): number {
  return Math.max(...[0, 1, 2].map((k) => Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k]))));
}

/** 0-100: how solid the footing is, not how likely the favourite is. */
export function confidenceOf(r: { depth: number; shotCover: number; sh: number; sa: number }, disagreement: number): number {
  const unit = (v: number) => Math.min(1, Math.max(0, v));
  return Math.round(100 * (0.3 * unit(r.depth / 20) + 0.2 * r.shotCover + 0.25 * unit(1.6 - ((r.sh + r.sa) / 2) * 4) + 0.25 * unit(1 - disagreement / 0.18)));
}
export const confidenceLabel = (c: number) => (c >= 75 ? "High" : c >= 50 ? "Medium" : "Low");

function halfShares(rows: Row[]): Record<string, number> {
  const acc: Record<string, [number, number]> = { all: [0, 0] };
  for (const r of rows) if (r.hthg >= 0 && r.hg >= 0) for (const k of ["all", r.comp]) { acc[k] ??= [0, 0]; acc[k][0] += r.hthg + r.htag; acc[k][1] += r.hg + r.ag; }
  const all = acc.all[1] ? acc.all[0] / acc.all[1] : 0.45;
  return Object.fromEntries(Object.entries(acc).map(([k, [a, b]]) => [k, +((a + all * 400) / (b + 400)).toFixed(4)]));
}

export function componentPredictions(m: Pick<Artifact, "eloModel" | "logistic" | "forest" | "boosted" | "rho">, r: Row): P3[] {
  return [predictLogistic(m.eloModel, r.x), outcomes(scoreMatrix(r.lh, r.la, m.rho)), predictLogistic(m.logistic, r.x), predictForest(m.forest, r.x), predictOutcome(m.boosted, r)];
}

export function trainAndEvaluate(db: Db, log: (s: string) => void = () => {}): Report {
  const t0 = Date.now(), tick = (s: string) => log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${s}`);
  const { rows: every } = buildDataset(loadMatches(db), DEFAULT_HYPER, SPLITS.train);
  const rows = every.filter(known);
  const span = (a: string, b: string) => rows.filter((r) => r.date >= a && r.date < b);
  const train = span(SPLITS.train, SPLITS.tune), tune = span(SPLITS.tune, SPLITS.blend), blend = span(SPLITS.blend, SPLITS.test), test = span(SPLITS.test, "9999");
  tick(`${rows.length} matches: ${train.length} train, ${tune.length} tune, ${blend.length} blend, ${test.length} test`);

  // Which kinds of information earn their place? Drop each group and see whether the tuning season gets worse.
  const groups = [...new Set(FEATURES.map((f) => f[1]))].filter((g) => g !== "strength") as FeatureGroup[];
  const without = (gs: FeatureGroup[]) => allColumns().filter((c) => !gs.includes(FEATURES[c][1]));
  const quick = train.slice(-45000);
  const tuneLoss = (cols: number[]) => { const m = trainLogistic(quick, cols, 110); return score3(tune.map((r) => predictLogistic(m, r.x)), ys(tune)).logLoss; };
  const full = tuneLoss(allColumns());
  const ablation = groups.map((g) => { const l = tuneLoss(without([g])); return { group: g as string, without: l, delta: l - full, kept: l - full > 0 }; });
  let columns = without(ablation.filter((a) => !a.kept).map((a) => a.group as FeatureGroup));
  // Groups can look useless one at a time and still matter together: only drop them if dropping them all is no worse.
  if (tuneLoss(columns) > full) { columns = allColumns(); ablation.forEach((a) => { a.kept = true; }); }
  tick(`features kept: ${columns.length} of ${FEATURES.length}`);

  const rho = fitRho(train);
  const eloModel = trainLogistic(train, [F.eloDiff], 120);
  const logistic = trainLogistic(train, columns);
  tick("logistic done");
  const forest = trainForest(train, columns);
  tick("forest done");
  const boosted = trainBoosted("outcome", train, columns, { rounds: 260, rate: 0.07, depth: 4, holdout: tune });
  tick(`boosted outcome done (${boosted.trees.length} rounds)`);
  const goals = trainBoosted("goals", train, columns, { rounds: 260, rate: 0.07, depth: 4, holdout: tune });
  tick(`boosted goals done (${goals.trees.length} rounds)`);

  const parts = { eloModel, logistic, forest, boosted, rho };
  const byModel = (rs: Row[]) => { const p = rs.map((r) => componentPredictions(parts, r)); return MODEL_IDS.map((_, m) => p.map((x) => x[m])); };
  const pb = byModel(blend), pt = byModel(test);
  const w = fitWeights(pb, ys(blend));
  const combine = (ps: P3[][]) => ps[0].map((_, i) => pool(ps.map((m) => m[i]), w));
  const eb = combine(pb), et = combine(pt);

  const single = MODEL_IDS.map((id, m) => ({ id: id as string, label: LABELS[id], blend: score3(pb[m], ys(blend)), test: score3(pt[m], ys(test)), weight: w[m], kept: w[m] > 0 }));
  const bestI = single.reduce((b, s, i) => (s.blend.logLoss < single[b].blend.logLoss ? i : b), 0);
  const diffs = test.map((r, i) => Math.log(et[i][r.y]) - Math.log(pt[bestI][i][r.y]));
  const diff = mean(diffs), se = Math.sqrt(mean(diffs.map((d) => (d - diff) ** 2)) / diffs.length);

  // Goal expectations: how much of the boosted model to mix into Dixon-Coles.
  const over = (r: Row) => r.hg + r.ag > 2;
  const goalLoss = (rs: Row[], share: number) => {
    let dev = 0; const ps: number[] = [];
    for (const r of rs) { const [a, b] = blendGoals(r, predictGoals(goals, r), share); dev += a - r.hg * Math.log(a) + b - r.ag * Math.log(b); ps.push(marketsFrom(scoreMatrix(a, b, rho)).over["2.5"]); }
    return { deviance: dev / rs.length, ou25: binaryScores(ps, rs.map(over)).logLoss };
  };
  const goalBlend = [0, 0.25, 0.5, 0.75, 1].map((s) => ({ s, l: goalLoss(blend, s).deviance })).reduce((a, b) => (b.l < a.l ? b : a)).s;
  const goalsTable = [["dixon-coles", 0], ["boosted", 1], ["blend", goalBlend]].map(([id, s]) => ({ id: id as string, ...goalLoss(test, s as number) }));
  tick(`goal blend ${goalBlend}`);

  // Leagues drift towards more or fewer goals. The blend season decides whether correcting for that is worth it.
  const later = [...tune, ...blend, ...test], raw = later.map((r) => blendGoals(r, predictGoals(goals, r), goalBlend)), scales = trailingScale(later, raw.map(([a, b]) => a + b));
  const deviance = (from: number, to: number, on: boolean) => { let t = 0; for (let i = from; i < to; i++) { const k = on ? scales[i] : 1, a = raw[i][0] * k, b = raw[i][1] * k; t += a - later[i].hg * Math.log(a) + b - later[i].ag * Math.log(b); } return t / (to - from); };
  const b0 = tune.length, b1 = b0 + blend.length, drift = deviance(b0, b1, true) < deviance(b0, b1, false);
  tick(`goal drift correction ${drift ? "used" : "not used"}: blend ${deviance(b0, b1, false).toFixed(5)} to ${deviance(b0, b1, true).toFixed(5)}, test ${deviance(b1, later.length, false).toFixed(5)} to ${deviance(b1, later.length, true).toFixed(5)}`);

  const halfShare = halfShares([...train, ...tune, ...blend]);
  const finals = test.map((r, i) => {
    const k = drift ? scales[b1 + i] : 1, lh = raw[b1 + i][0] * k, la = raw[b1 + i][1] * k;
    const mk = marketsFrom(reconcile(scoreMatrix(lh, la, rho), et[i]));
    const hs = halfShare[r.comp] ?? halfShare.all;
    return { r, p: et[i], lh, la, mk, conf: confidenceOf(r, spread(pt.map((m) => m[i]))), half: outcomes(scoreMatrix(lh * hs, la * hs, rho)) };
  });
  tick("markets done");

  const binary = (id: string, label: string, f: (x: (typeof finals)[number]) => [number, boolean] | null) => {
    const pairs = finals.map(f).filter((x): x is [number, boolean] => x !== null), c = calibration(pairs), s = binaryScores(pairs.map((p) => p[0]), pairs.map((p) => p[1]));
    return { id, label, ...s, calibrationError: c.error, bins: c.bins };
  };
  const markets = [
    ...(["0.5", "1.5", "2.5", "3.5", "4.5"] as const).map((l) => binary(`over${l}`, `Over ${l} goals`, (x) => [x.mk.over[l], x.r.hg + x.r.ag > +l])),
    binary("btts", "Both teams score", (x) => [x.mk.btts, x.r.hg > 0 && x.r.ag > 0]),
    binary("cs-home", "Home clean sheet", (x) => [x.mk.cleanSheet.home, x.r.ag === 0]),
    binary("cs-away", "Away clean sheet", (x) => [x.mk.cleanSheet.away, x.r.hg === 0]),
    binary("ht-home", "Home ahead at half time", (x) => (x.r.hthg < 0 ? null : [x.half[0], x.r.hthg > x.r.htag])),
    binary("ht-draw", "Level at half time", (x) => (x.r.hthg < 0 ? null : [x.half[1], x.r.hthg === x.r.htag])),
  ];
  const triples = (xs: typeof finals) => xs.flatMap((x) => x.p.map((p, k) => [p, k === x.r.y] as [number, boolean]));
  const cal = calibration(triples(finals));
  const baseLoss = (xs: typeof finals) => { const c = [0, 1, 2].map((k) => (xs.filter((x) => x.r.y === k).length + 1) / (xs.length + 3)); return -xs.reduce((s, x) => s + Math.log(c[x.r.y]), 0) / xs.length; };

  const comps = [...new Set(test.map((r) => r.comp))].map((id) => {
    const xs = finals.filter((x) => x.r.comp === id), s = score3(xs.map((x) => x.p), xs.map((x) => x.r.y));
    return { id, name: COMPETITION_BY_ID.get(id)!.name, n: xs.length, logLoss: s.logLoss, baseLogLoss: baseLoss(xs), accuracy: s.accuracy, calibrationError: calibration(triples(xs)).error };
  }).sort((a, b) => (a.logLoss - a.baseLogLoss) - (b.logLoss - b.baseLogLoss));
  const months = [...new Set(test.map((r) => r.date.slice(0, 7)))].map((month) => { const xs = finals.filter((x) => x.r.date.startsWith(month)), s = score3(xs.map((x) => x.p), xs.map((x) => x.r.y)); return { month, n: xs.length, logLoss: s.logLoss, accuracy: s.accuracy }; }).filter((m) => m.n >= 100);
  const confidence = ["High", "Medium", "Low"].map((label) => { const xs = finals.filter((x) => confidenceLabel(x.conf) === label), s = score3(xs.map((x) => x.p), xs.map((x) => x.r.y)); return { label, n: xs.length, logLoss: s.logLoss, accuracy: s.accuracy, calibrationError: calibration(triples(xs)).error }; });

  // "Strong" has to be earned: the bar is where the test record itself supports a high hit rate.
  const strongFor = (outcome: Report["strong"][number]["outcome"], from: number, f: (x: (typeof finals)[number]) => [number, boolean]) => {
    const hit = finals.filter((x) => x.conf >= 50).map(f).filter(([p]) => p >= from), h = hit.filter(([, y]) => y).length;
    return { outcome, from, n: hit.length, hits: h, low: wilsonLow(h, hit.length) };
  };
  const strong = [
    strongFor("home", 0.6, (x) => [x.p[0], x.r.y === 0]), strongFor("away", 0.55, (x) => [x.p[2], x.r.y === 2]),
    strongFor("over", 0.6, (x) => [x.mk.over["2.5"], over(x.r)]), strongFor("under", 0.58, (x) => [1 - x.mk.over["2.5"], !over(x.r)]),
    strongFor("btts", 0.58, (x) => [x.mk.btts, x.r.hg > 0 && x.r.ag > 0]),
  ];

  // Against the bookmakers: average prices taken before the match (closing prices where that's all there is).
  const odds = new Map<number, number[]>();
  for (const o of db.prepare("SELECT o.fixture_id AS id, o.phase, o.o1, o.ox, o.o2 FROM odds o JOIN fixtures f ON f.id = o.fixture_id WHERE o.market = '1x2' AND o.bookmaker = 'average' AND f.date >= ? ORDER BY o.phase").all(SPLITS.test) as { id: number; phase: string; o1: number; ox: number; o2: number }[]) odds.set(o.id, [o.o1, o.ox, o.o2]);
  const priced = finals.filter((x) => odds.has(x.r.id));
  const market = priced.length ? { n: priced.length, model: score3(priced.map((x) => x.p), priced.map((x) => x.r.y)), market: score3(priced.map((x) => fairOdds(odds.get(x.r.id)!) as P3), priced.map((x) => x.r.y)) } : null;
  const value = [[0, 0.05], [0.05, 0.1], [0.1, 0.2], [0.2, 9]].map(([lo, hi]) => {
    const wins: number[] = [];
    for (const x of priced) odds.get(x.r.id)!.forEach((o, k) => { const ev = x.p[k] * o - 1; if (ev > lo && ev <= hi) wins.push(k === x.r.y ? o : 0); });
    const roi = mean(wins) - 1, e = Math.sqrt(mean(wins.map((v) => (v - roi - 1) ** 2)) / Math.max(1, wins.length));
    return { edge: hi > 1 ? `Over ${lo * 100}%` : `${lo * 100} to ${hi * 100}%`, bets: wins.length, staked: wins.length, returned: wins.reduce((a, b) => a + b, 0), roi, roiLow: roi - 1.96 * e, roiHigh: roi + 1.96 * e };
  });
  const gain = boosted.importance.reduce((a, b) => a + b, 0) || 1;

  // Refit on everything played so far, keeping the settings and weights chosen above.
  tick("refitting on all matches");
  const id = `v${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const totals = finals.map((x) => x.lh + x.la).sort((a, b) => a - b);
  const finalGoals = trainBoosted("goals", rows, columns, { rounds: goals.trees.length, rate: 0.07, depth: 4 });
  const last = Date.parse(rows[rows.length - 1].date) - 365 * 86_400_000, year = rows.filter((r) => Date.parse(r.date) > last);
  const saidYear = year.reduce((t, r) => { const [a, b] = blendGoals(r, predictGoals(finalGoals, r), goalBlend); return t + a + b; }, 0);
  const goalScale = drift ? +((year.reduce((t, r) => t + r.hg + r.ag, 0) + 2000) / (saidYear + 2000)).toFixed(4) : 1;
  const artifact: Artifact = {
    id, rho: fitRho(rows), columns,
    eloModel: trainLogistic(rows, [F.eloDiff], 120), logistic: trainLogistic(rows, columns), forest: trainForest(rows, columns),
    boosted: trainBoosted("outcome", rows, columns, { rounds: boosted.trees.length, rate: 0.07, depth: 4 }),
    goals: finalGoals, goalScale,
    weights: Object.fromEntries(MODEL_IDS.map((m, i) => [m, w[i]])) as Artifact["weights"], goalBlend, halfShare: halfShares(rows),
    means: allColumns().map((c) => { const v = rows.map((r) => r.x[c]).filter((q) => !Number.isNaN(q)); return v.length ? mean(v) : null; }),
    totalQuantiles: [totals[Math.floor(totals.length * 0.25)], totals[Math.floor(totals.length * 0.75)]], strong,
  };
  const freq = [0, 1, 2].map((k) => train.filter((r) => r.y === k).length / train.length) as P3;
  const report: Report = {
    id, splits: { ...SPLITS, end: test[test.length - 1]?.date ?? "", counts: { train: train.length, tune: tune.length, blend: blend.length, test: test.length } }, rho,
    models: [
      { id: "ensemble", label: "Combined model", blend: score3(eb, ys(blend)), test: score3(et, ys(test)), weight: null, kept: true }, ...single,
      { id: "base-rate", label: "Long-run averages only", blend: null, test: score3(test.map(() => freq), ys(test)), weight: null, kept: false },
    ],
    ensembleVsBest: { best: single[bestI].label, diff, low: diff - 1.96 * se, high: diff + 1.96 * se }, market, ablation, goals: goalsTable, goalBlend, goalDrift: { used: drift, scale: goalScale }, markets,
    outcomeBins: cal.bins, calibrationError: cal.error,
    scoreline: { n: finals.length, exact: mean(finals.map((x) => +(x.mk.scorelines[0].h === x.r.hg && x.mk.scorelines[0].a === x.r.ag))), top3: mean(finals.map((x) => +x.mk.scorelines.slice(0, 3).some((s) => s.h === x.r.hg && s.a === x.r.ag))), alwaysOneOne: mean(finals.map((x) => +(x.r.hg === 1 && x.r.ag === 1))) },
    competitions: comps, months, confidence, strong, value,
    importance: columns.map((c, i) => ({ feature: FEATURES[c][0], group: FEATURES[c][1], share: boosted.importance[i] / gain })).sort((a, b) => b.share - a.share).slice(0, 12),
  };
  transaction(db, () => {
    db.prepare("UPDATE model_versions SET active = 0").run();
    db.prepare("INSERT INTO model_versions VALUES (?, ?, ?, 1, ?, ?)").run(id, new Date().toISOString(), rows[rows.length - 1].date, JSON.stringify(report), JSON.stringify(artifact));
    const put = db.prepare("INSERT INTO backtest_predictions VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const x of finals) put.run(id, x.r.id, x.p[0], x.p[1], x.p[2], x.lh, x.la, x.mk.scorelines[0].h, x.mk.scorelines[0].a, x.mk.over["2.5"], x.mk.btts, x.conf);
  });
  tick(`saved ${id}`);
  return report;
}
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
