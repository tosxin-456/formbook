// Live predictions: scores every fixture in the coming weeks and appends the result to the history.
import { transaction, type Db } from "../db.ts";
import { buildDataset, DEFAULT_HYPER, F, FEATURES, loadMatches, type FeatureGroup, type Row } from "./features.ts";
import { predictGoals, type P3 } from "./learners.ts";
import { marketsFrom, outcomes, reconcile, scoreMatrix, simulateUncertainty, type Interval, type Markets } from "./markets.ts";
import { blendGoals, componentPredictions, confidenceOf, MODEL_IDS, pool, spread, type Artifact, type ModelId } from "./train.ts";

export const HORIZON_DAYS = 28;

export interface Factor { group: FeatureGroup; /** Change in P(home win) minus P(away win) caused by this information. */ swing: number }
export interface PredictionDetail {
  matrix: number[][];
  markets: Markets;
  half: { result: P3; first: [number, number]; second: [number, number]; share: number };
  components: Record<ModelId, P3>;
  weights: Record<ModelId, number>;
  disagreement: number;
  intervals: { home: Interval; draw: Interval; away: Interval };
  factors: Factor[];
  features: Record<string, number | null>;
  elo: [number, number];
  data: { depth: number; shotCover: number; ratingError: number };
  tempo: "Slow" | "Average" | "Fast";
  dominance: number;
}

export function loadArtifact(db: Db): Artifact | null {
  const row = db.prepare("SELECT artifact FROM model_versions WHERE active = 1 ORDER BY created_at DESC LIMIT 1").get() as { artifact: string } | undefined;
  return row ? (JSON.parse(row.artifact) as Artifact) : null;
}

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const r3 = (p: P3): P3 => [round(p[0]), round(p[1]), round(p[2])];

export function outcomeOf(m: Artifact, r: Row): { p: P3; parts: P3[] } {
  const parts = componentPredictions(m, r);
  return { p: pool(parts, MODEL_IDS.map((k) => m.weights[k])), parts };
}

/** What each kind of information does to the prediction: set it to an average value and see how far the numbers move. */
export function explain(m: Artifact, r: Row, p: P3): Factor[] {
  const base = p[0] - p[2];
  const groups = [...new Set(m.columns.map((c) => FEATURES[c][1]))].filter((g) => g !== "context");
  return groups.map((group) => {
    const x = Float32Array.from(r.x);
    FEATURES.forEach(([, g], i) => { if (g === group) x[i] = m.means[i] ?? NaN; });
    const flat = group === "strength" ? { lh: Math.exp(m.means[F.logLh] ?? 0.35), la: Math.exp(m.means[F.logLa] ?? 0.15) } : {};
    const q = outcomeOf(m, { ...r, ...flat, x }).p;
    return { group, swing: round(base - (q[0] - q[2])) };
  }).sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
}

export function predictRow(m: Artifact, r: Row): { p: P3; lh: number; la: number; confidence: number; detail: PredictionDetail } {
  const { p, parts } = outcomeOf(m, r);
  const [lh, la] = blendGoals(r, predictGoals(m.goals, r), m.goalBlend).map((v) => v * (m.goalScale ?? 1));
  const matrix = reconcile(scoreMatrix(lh, la, m.rho), p), markets = marketsFrom(matrix);
  const share = m.halfShare[r.comp] ?? m.halfShare.all, disagreement = spread(parts);
  const total = lh + la;
  return {
    p, lh, la, confidence: confidenceOf(r, disagreement),
    detail: {
      matrix: matrix.slice(0, 9).map((row) => row.slice(0, 9).map((v) => round(v, 5))), markets,
      half: { result: r3(outcomes(scoreMatrix(lh * share, la * share, m.rho))), first: [round(lh * share, 2), round(la * share, 2)], second: [round(lh * (1 - share), 2), round(la * (1 - share), 2)], share },
      components: Object.fromEntries(MODEL_IDS.map((k, i) => [k, r3(parts[i])])) as Record<ModelId, P3>, weights: m.weights, disagreement: round(disagreement),
      intervals: simulateUncertainty(lh, la, r.sh, r.sa, m.rho, p, r.id),
      factors: explain(m, r, p),
      features: Object.fromEntries(FEATURES.map(([n], i) => [n, Number.isNaN(r.x[i]) ? null : round(r.x[i], 3)])),
      elo: [Math.round(r.eloH), Math.round(r.eloA)], data: { depth: r.depth, shotCover: r.shotCover, ratingError: round((r.sh + r.sa) / 2, 3) },
      tempo: total < m.totalQuantiles[0] ? "Slow" : total > m.totalQuantiles[1] ? "Fast" : "Average", dominance: round(lh / total, 3),
    },
  };
}

/** Appends a prediction for each upcoming fixture whose numbers have changed since last time. Never touches old ones. */
export function predictUpcoming(db: Db, now = new Date()): { considered: number; added: number } {
  const m = loadArtifact(db);
  if (!m) throw new Error("No trained model yet. Run: npm run data:train");
  const today = now.toISOString().slice(0, 10), until = new Date(now.getTime() + HORIZON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const kickoffs = new Map((db.prepare("SELECT id, kickoff FROM fixtures WHERE status = 'scheduled' AND date BETWEEN ? AND ?").all(today, until) as { id: number; kickoff: string | null }[]).map((r) => [r.id, r.kickoff]));
  const rows = buildDataset(loadMatches(db), DEFAULT_HYPER, today, until).rows.filter((r) => {
    if (r.y >= 0 || !kickoffs.has(r.id)) return false;
    const k = kickoffs.get(r.id);
    return k ? Date.parse(k) > now.getTime() : r.date > today; // a prediction made after kickoff isn't one
  });
  const last = db.prepare("SELECT model_version AS v, ph, pd, pa, lh, la FROM predictions WHERE fixture_id = ? ORDER BY id DESC LIMIT 1");
  const srcs = db.prepare("SELECT source FROM fixture_sources WHERE fixture_id = ?");
  const put = db.prepare("INSERT INTO predictions (fixture_id, model_version, predicted_at, ph, pd, pa, lh, la, score_h, score_a, over25, btts, confidence, sources, detail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  let added = 0;
  transaction(db, () => {
    for (const r of rows) {
      const q = predictRow(m, r), prev = last.get(r.id) as { v: string; ph: number; pd: number; pa: number; lh: number; la: number } | undefined;
      if (prev && prev.v === m.id && Math.abs(prev.ph - q.p[0]) + Math.abs(prev.pd - q.p[1]) + Math.abs(prev.pa - q.p[2]) + Math.abs(prev.lh - q.lh) + Math.abs(prev.la - q.la) < 1e-3) continue;
      const mk = q.detail.markets, used = new Set(["football-data-uk", ...(srcs.all(r.id) as { source: string }[]).map((s) => s.source)]);
      put.run(r.id, m.id, now.toISOString(), q.p[0], q.p[1], q.p[2], q.lh, q.la, mk.scorelines[0].h, mk.scorelines[0].a, mk.over["2.5"], mk.btts, q.confidence, JSON.stringify([...used]), JSON.stringify(q.detail));
      added++;
    }
  });
  return { considered: rows.length, added };
}
