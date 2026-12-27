import assert from "node:assert/strict";
import { test } from "node:test";
import { fitDixonColes, dcExpectation, type DcMatch } from "../src/lib/platform/model/dixonColes.ts";
import { buildDataset, F, N_FEATURES, type loadMatches, type Row } from "../src/lib/platform/model/features.ts";
import { predictLogistic, predictOutcome, trainBoosted, trainLogistic } from "../src/lib/platform/model/learners.ts";
import { marketsFrom, outcomes, reconcile, rng, scoreMatrix, simulateUncertainty } from "../src/lib/platform/model/markets.ts";
import { calibration, fairOdds, score3, wilsonLow } from "../src/lib/platform/model/metrics.ts";
import { fitWeights } from "../src/lib/platform/model/train.ts";

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not close to ${b}`);
type Raw = ReturnType<typeof loadMatches>;

test("scorelines add up to 1 and the markets agree with each other", () => {
  const m = scoreMatrix(1.6, 1.1, -0.08), k = marketsFrom(m), [h, d, a] = outcomes(m);
  near(m.flat().reduce((x, y) => x + y, 0), 1);
  near(h + d + a, 1);
  near(k.over["0.5"], 1 - m[0][0]);
  assert.ok(k.over["1.5"] > k.over["2.5"] && k.over["2.5"] > k.over["3.5"]);
  near(k.atLeast.home[0], 1 - k.cleanSheet.away);
  near(k.expectedGoals.home, 1.6, 0.02);
});

test("Poisson without correction matches the textbook value", () => near(scoreMatrix(1, 1, 0)[0][0], Math.exp(-2), 1e-6));

test("reconciling to a 1X2 keeps the grid valid", () => {
  const m = reconcile(scoreMatrix(1.4, 1.2, -0.05), [0.5, 0.2, 0.3]), o = outcomes(m);
  near(o[0], 0.5); near(o[1], 0.2); near(o[2], 0.3);
});

test("simulated ranges contain the published number and repeat exactly", () => {
  const run = () => simulateUncertainty(1.6, 1.1, 0.2, 0.2, -0.05, [0.5, 0.26, 0.24], 42);
  const r = run();
  assert.ok(r.home.low < 0.5 && r.home.high > 0.5);
  assert.deepEqual(r, run());
});

test("Dixon-Coles recovers which team attacks better", () => {
  const r = rng(1), strength = [1.6, 1.2, 0.9, 0.6], ms: DcMatch[] = [];
  const draw = (l: number) => { let k = 0, p = Math.exp(-l), s = p; const u = r(); while (u > s && k < 15) { k++; p *= l / k; s += p; } return k; };
  for (let d = 0; d < 40; d++) for (let h = 0; h < 4; h++) for (let a = 0; a < 4; a++) if (h !== a) ms.push({ h, a, day: d * 7, yh: draw(1.5 * strength[h]), ya: draw(1.1 * strength[a]) });
  const flat = () => ({ attack: 1, defence: 1 }), fit = fitDixonColes(ms, 280, 1000, flat);
  const at = [0, 1, 2, 3].map((t) => fit.teams.get(t)!.attack);
  assert.ok(at[0] > at[1] && at[1] > at[2] && at[2] > at[3]);
  const e = dcExpectation(fit, 0, 3, flat), unknown = dcExpectation(fit, 0, 99, flat);
  assert.ok(e.lh > e.la);
  assert.ok(unknown.sh > e.sh, "an unseen opponent must be less certain");
});

/** A small league with real-looking structure, used to check what reaches the features. */
function league(): Raw {
  const r = rng(3), out: Raw = [];
  let id = 0;
  for (let round = 0; round < 60; round++) for (let g = 0; g < 5; g++) {
    const date = new Date(Date.UTC(2012, 0, 1 + round * 7)).toISOString().slice(0, 10);
    const home = ((round + g) % 10) + 1, away = ((round + 9 - g) % 10) + 1;
    if (home === away) continue;
    out.push({ id: ++id, comp: "ENG1", season: "2012-13", date, home, away, status: "finished", hg: Math.floor(r() * 4), ag: Math.floor(r() * 3), hthg: 0, htag: 0, hs: 12, as: 9, hst: 5, ast: 3, hc: 5, ac: 4 });
  }
  return out;
}

test("no leakage: changing a match, its day-mates or the future can't change its features", () => {
  const ms = league(), date = ms[200].date;
  const at = (d: Raw) => buildDataset(d, undefined, "2012-01-01").rows.filter((r) => r.date === date).map((r) => [r.lh, r.la, r.eloH, ...r.x]);
  const before = at(ms);
  assert.ok(before.length > 1);
  const after = at(ms.map((m) => (m.date >= date ? { ...m, hg: 9, ag: 0, hst: 20, hs: 30 } : m)));
  assert.deepEqual(after, before);
  const past = at(ms.map((m) => (m.date < date ? { ...m, hg: 5 } : m)));
  assert.notDeepEqual(past, before);
});

test("a scheduled match gets features but never teaches the model anything", () => {
  const ms = league(), last = ms[ms.length - 1];
  const extra = { ...last, id: 9999, status: "scheduled", hg: null as unknown as number, ag: null as unknown as number };
  const rows = buildDataset([...ms, extra], undefined, "2012-01-01").rows;
  assert.equal(rows.find((r) => r.id === 9999)!.y, -1);
  assert.deepEqual(rows.filter((r) => r.id !== 9999).map((r) => r.lh), buildDataset(ms, undefined, "2012-01-01").rows.map((r) => r.lh));
});

function synthetic(n: number): Row[] {
  const r = rng(5);
  return Array.from({ length: n }, (_, i) => {
    const x = new Float32Array(N_FEATURES).fill(NaN), z = r() * 4 - 2;
    x[F.eloDiff] = z;
    const p = 1 / (1 + Math.exp(-z)), u = r(), y = u < p * 0.75 ? 0 : u < p * 0.75 + 0.25 ? 1 : 2;
    return { id: i, comp: "ENG1", date: "", home: 1, away: 2, hg: 0, ag: 0, hthg: 0, htag: 0, y, x, lh: 1.4, la: 1.1, sh: 0, sa: 0, eloH: 0, eloA: 0, shotCover: 0, depth: 0 };
  });
}

test("the learners find a real signal and beat base rates", () => {
  const rows = synthetic(8000), train = rows.slice(0, 6000), hold = rows.slice(6000), y = hold.map((r) => r.y);
  const base = score3(hold.map(() => [0.375, 0.25, 0.375]), y).logLoss;
  const lin = trainLogistic(train, [F.eloDiff]), gb = trainBoosted("outcome", train, [F.eloDiff], { rounds: 40, rate: 0.1, depth: 3 });
  for (const f of [(r: Row) => predictLogistic(lin, r.x), (r: Row) => predictOutcome(gb, r)]) {
    const ps = hold.map(f);
    ps.forEach((p) => near(p[0] + p[1] + p[2], 1));
    assert.ok(score3(ps, y).logLoss < base - 0.03);
  }
});

test("ensemble weights favour the informative model", () => {
  const y = Array.from({ length: 900 }, (_, i) => i % 3);
  const good = y.map((v) => [0, 1, 2].map((k) => (k === v ? 0.6 : 0.2)) as [number, number, number]), noise = y.map((_, i) => [0, 1, 2].map((k) => (k === (i * 7 + 1) % 5 % 3 ? 0.6 : 0.2)) as [number, number, number]);
  const w = fitWeights([good, noise], y);
  assert.ok(w[0] > w[1]);
});

test("metrics", () => {
  const s = score3([[1, 0, 0], [1 / 3, 1 / 3, 1 / 3]], [0, 1]);
  near(s.brier, (0 + 2 / 3) / 2); near(s.logLoss, Math.log(3) / 2);
  const fair = fairOdds([1.9, 3.6, 4.2]);
  near(fair.reduce((a, b) => a + b, 0), 1);
  assert.ok(fair[0] < 1 / 1.9);
  near(calibration([[0.75, true], [0.75, true], [0.75, true], [0.75, false]]).error, 0);
  assert.ok(wilsonLow(7, 10) < 0.7);
});

test("the scoring correction only looks backwards", async () => {
  const { trailingScale } = await import("../src/lib/platform/model/train.ts");
  const rows = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2024, 0, 1 + Math.floor(i / 2))).toISOString().slice(0, 10), hg: 3, ag: 3 }));
  const said = rows.map(() => 3), a = trailingScale(rows, said);
  assert.equal(a[0], 1);
  assert.equal(a[1], 1); // same day as the first match, so its result isn't known yet
  assert.ok(a[59] > a[2]);
  const b = trailingScale(rows.map((r, i) => (i >= 40 ? { ...r, hg: 9 } : r)), said);
  assert.deepEqual(a.slice(0, 42), b.slice(0, 42));
});
