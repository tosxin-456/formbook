import assert from "node:assert/strict";
import { test } from "node:test";
import { words } from "../src/lib/platform/scoring/compare.ts";
import { checkWeights, correlation, learnSteady, MIN_PEERS, scorePool, steadied, type Person } from "../src/lib/platform/scoring/engine.ts";
import { countDetail, FIELDS, mainRole, progresses, type DetailEvent } from "../src/lib/platform/scoring/events.ts";
import { identify, sameName, type Candidate } from "../src/lib/platform/scoring/identity.ts";
import { ADJUSTED, BOARDS, DEFAULT_WEIGHTS, MODELS, PROFILE, STAT, type Totals } from "../src/lib/platform/scoring/metrics.ts";
import { fairGoals, fit, matchWord } from "../src/lib/platform/scoring/season.ts";
import { apiTotals } from "../src/lib/platform/sources/keyed.ts";

// ---- helpers ----
/** A believable season, varied by i so that nobody ties. */
function season(i: number, minutes = 2700, change: Partial<Record<string, number>> = {}): Totals {
  const n = minutes / 90, counts = Object.fromEntries(FIELDS.map((f, j) => [f, n * (1 + ((i * 7 + j * 3) % 11) / 10)])) as Record<string, number>;
  Object.assign(counts, { passes: n * 50, completed: n * (38 + (i % 8)), tackles: n * 2, tackles_won: n * (1 + (i % 5) / 10), np_shots: n * 2, sot: n * 0.8, np_goals: n * 0.2 }, Object.fromEntries(Object.entries(change).map(([k, v]) => [k, v! * n])));
  return { minutes, counts, adj: Object.fromEntries(ADJUSTED.map((f) => [f, counts[f]])) };
}
const backs = (n = 20): Person[] => Array.from({ length: n }, (_, i) => ({ id: i, role: "CB" as const, totals: season(i) }));
const A = { id: 1, name: "A" }, B = { id: 2, name: "B" }, G = { id: 9, name: "Keeper" }, home = { name: "Home" }, away = { name: "Away" };
let seq = 0;
const ev = (type: string, player: { id: number; name: string } | undefined, extra: Partial<DetailEvent> = {}): DetailEvent => ({ id: `e${seq++}`, period: 1, timestamp: `00:00:${String(seq % 60).padStart(2, "0")}.000`, type: { name: type }, team: home, possession: 1, possession_team: home, location: [60, 40], ...(player ? { player } : {}), ...extra });

// ---- counting ----
test("progress means a quarter closer to goal and at least five yards", () => {
  assert.equal(progresses([60, 40], [80, 40]), true);
  assert.equal(progresses([60, 40], [70, 40]), false);
  assert.equal(progresses([110, 40], [114, 40]), false);
  assert.equal(progresses([80, 40], [60, 40]), false);
});
test("a goal credits the shooter, the passer and the moves before it", () => {
  const p = ev("Pass", B, { pass: { end_location: [108, 40], goal_assist: true, length: 40 } });
  const c = countDetail([ev("Pass", A, { pass: { end_location: [62, 40] } }), p, ev("Shot", A, { location: [108, 40], shot: { statsbomb_xg: 0.3, outcome: { name: "Goal" }, type: { name: "Open Play" }, key_pass_id: p.id } })]);
  assert.deepEqual([c.get(1)!.goals, c.get(1)!.np_goals, c.get(1)!.sot, c.get(1)!.np_xg, c.get(1)!.sca], [1, 1, 1, 0.3, 1]);
  assert.deepEqual([c.get(2)!.assists, c.get(2)!.key_passes, c.get(2)!.xa, c.get(2)!.sca, c.get(2)!.gca, c.get(2)!.prog_passes, c.get(2)!.box_passes], [1, 1, 0.3, 1, 1, 1, 1]);
});
test("penalties never count towards non-penalty figures, and shoot-outs don't count at all", () => {
  const pen = (period: number) => ev("Shot", A, { period, shot: { statsbomb_xg: 0.78, outcome: { name: "Goal" }, type: { name: "Penalty" } } }), c = countDetail([pen(1), pen(5)]).get(1)!;
  assert.deepEqual([c.goals, c.np_goals, c.np_xg, c.np_shots, c.shots], [1, 0, 0, 0, 1]);
});
test("a goalkeeper is judged on shots on target only", () => {
  const shot = (how: string, xg: number) => { const s = ev("Shot", A, { team: away, shot: { statsbomb_xg: xg, outcome: { name: how }, type: { name: "Open Play" } } }); return [s, ev("Goal Keeper", G, { goalkeeper: { type: { name: "Shot Faced" } }, related_events: [s.id!] })]; };
  const c = countDetail([...shot("Saved", 0.4), ...shot("Goal", 0.1), ...shot("Off T", 0.5)]).get(9)!;
  assert.deepEqual([c.sot_faced, c.saves, c.conceded, c.np_conceded, +c.xg_faced.toFixed(2)], [2, 1, 1, 1, 0.5]);
});
test("a mistake costs a goal only if the opponent's next shot goes in soon after", () => {
  const at = (s: string) => ({ timestamp: `00:10:${s}.000` }), goal = { shot: { statsbomb_xg: 0.2, outcome: { name: "Goal" }, type: { name: "Open Play" } }, team: away };
  assert.equal(countDetail([ev("Error", A, at("00")), ev("Shot", B, { ...goal, ...at("08") })]).get(1)!.errors_goal, 1);
  assert.equal(countDetail([ev("Error", A, at("00")), ev("Shot", B, { ...goal, ...at("40") })]).get(1)!.errors_goal, 0);
});
test("the position played longest is the one that counts", () => {
  const name = (p: string) => (p === "Left Back" ? "LB" as const : p === "Center Back" ? "CB" as const : null);
  assert.equal(mainRole([{ position: "Left Back", from: "00:00", to: "20:00" }, { position: "Center Back", from: "20:00", to: null }], 95, name), "CB");
});

// ---- the model itself ----
test("every position's weights add up to 100 and use figures that exist", () => {
  assert.equal(checkWeights(DEFAULT_WEIGHTS), null);
  for (const m of MODELS) for (const id of PROFILE[m.id]) assert.ok(STAT.has(id), `${m.id} ${id}`);
  for (const b of BOARDS) for (const id of b.stats) for (const m of b.models) assert.ok(PROFILE[m].includes(id), `${b.id}: ${m} has no ${id}`);
});
test("no figure is used twice in one position, and none dominates", () => {
  for (const m of MODELS) {
    const used = DEFAULT_WEIGHTS[m.id].flatMap((p) => p.stats.map(([id, w]) => ({ id, w: p.weight * w })));
    assert.equal(new Set(used.map((u) => u.id)).size, used.length, m.id);
    if (m.id !== "GK") assert.ok(Math.max(...used.map((u) => u.w)) <= 20, `${m.id} leans too hard on one figure`);
  }
});
test("goals and assists alone never decide a position", () => {
  for (const m of MODELS) { const w = DEFAULT_WEIGHTS[m.id].reduce((s, p) => s + p.weight * p.stats.filter(([id]) => ["npGoals", "allGoals", "assists"].includes(id)).reduce((a, [, x]) => a + x, 0), 0); assert.ok(w <= 25, m.id); }
});
test("bad weights are refused", () => {
  const change = (f: (w: typeof DEFAULT_WEIGHTS) => void) => { const w = structuredClone(DEFAULT_WEIGHTS); f(w); return checkWeights(w); };
  assert.match(change((w) => { w.CB[0].weight = 50; })!, /not 100/);
  assert.match(change((w) => { w.CB[0].stats[0][0] = "vibes"; })!, /doesn't exist/);
  assert.ok(change((w) => { w.CB[0].weight = -5; }));
  assert.ok(checkWeights(null));
});

// ---- scoring ----
test("scores rise when a good figure rises and fall when mistakes do", () => {
  const score = (change: Record<string, number>) => { const p = backs(); p[5] = { ...p[5], totals: season(5, 2700, change) }; return scorePool(p, DEFAULT_WEIGHTS).get(p[5])!.score!; };
  const now = score({});
  assert.ok(score({ interceptions: 9 }) > now);
  assert.ok(score({ errors: 9 }) < now);
  assert.ok(score({ fouls: 0.01 }) > now);
});
test("a short hot streak doesn't outrank a full season", () => {
  const p = backs(), star = { interceptions: 4, blocks: 4, recoveries: 4, clearances: 4, aerial_won: 4, aerial_lost: 0.01, prog_passes: 4, prog_carries: 4, completed: 47, tackles_won: 1.9, dribbled_past: 0.01, errors: 0.01, fouls: 0.01, dispossessed: 0.01, miscontrols: 0.01 };
  p[0] = { ...p[0], totals: season(0, 2700, star) }; p[1] = { ...p[1], totals: season(0, 180, star) };
  const s = scorePool(p, DEFAULT_WEIGHTS);
  assert.ok(s.get(p[0])!.score! > s.get(p[1])!.score!);
  assert.ok(s.get(p[0])!.trust > s.get(p[1])!.trust);
  assert.equal(steadied(1, 0, 900, 900), 0.5);
});
test("missing figures are missing, not nought, and too many mean no score", () => {
  const p = backs().map((x) => { const t = structuredClone(x.totals); delete t.counts.errors; return { ...x, totals: t }; }), s = scorePool(p, DEFAULT_WEIGHTS).get(p[3])!;
  assert.equal(s.marks.errors, undefined);
  assert.ok(s.missing.includes("Mistakes leading to a shot"));
  assert.ok(s.score != null && Math.abs(s.coverage - 0.895) < 0.001);
  const thin = backs().map((x) => ({ ...x, totals: { minutes: 2700, counts: { tackles: x.id + 1, all_xg: 1 }, adj: {} } })), t = scorePool(thin, DEFAULT_WEIGHTS).get(thin[3])!;
  assert.equal(t.score, null); assert.equal(t.rank, null); assert.ok(t.marks.tackles);
});
test("too few players in a position means no score", () => {
  const p = backs(MIN_PEERS - 1);
  assert.equal(scorePool(p, DEFAULT_WEIGHTS).get(p[0])!.score, null);
});
test("left and right share a list but positions never mix", () => {
  const p: Person[] = [...backs(), ...Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, role: i % 2 ? "LB" as const : "RB" as const, totals: season(i) }))], s = scorePool(p, DEFAULT_WEIGHTS);
  assert.equal(s.get(p[0])!.of, 20); assert.equal(s.get(p[20])!.of, 20);
  assert.equal(new Set(p.slice(20).map((x) => s.get(x)!.rank)).size, 20);
});
test("the same person twice in a pool is scored once per position", () => {
  const p = backs(); p.push({ id: 0, role: "DM", totals: season(0) });
  assert.equal(scorePool(p, DEFAULT_WEIGHTS).size, 21);
});
test("figures that repeat need fewer minutes than figures that don't", () => {
  const halves = Array.from({ length: 60 }, (_, i) => ({ role: "CB" as const, a: season(i, 1500, { completed: 30 + i / 4, errors: ((i * 13) % 17) / 100 }), b: season(i, 1500, { completed: 30 + i / 4, errors: ((i * 29) % 19) / 100 }) })), k = learnSteady(halves).CB!;
  assert.ok(k.passPct < k.errors);
  assert.ok(correlation([1, 2, 3], [2, 4, 6]) > 0.999);
});

// ---- the same person? ----
const who = (key: string, o: Partial<Candidate> = {}): Candidate => ({ key, name: "Emerson", nation: "Brazil", born: "1999-01-14", team: 1, line: "DEF", ...o });
const ask = { name: "Emerson", nation: "Brazil", born: null, team: null, line: "DEF", sameTime: false, season: 2022 };
test("a shared name alone never joins two players", () => {
  assert.equal(identify({ ...ask, nation: null }, [who("a")]).key, null);
  assert.equal(identify({ ...ask, nation: "Italy" }, [who("a")]).key, null);
  assert.equal(identify({ ...ask, line: "FWD" }, [who("a")]).key, null);
});
test("two equally good candidates are left alone, and a birthday settles it", () => {
  const both = [who("a"), who("b", { born: "1994-08-03" })];
  assert.equal(identify(ask, both).key, null);
  assert.equal(identify({ ...ask, born: "1994-08-03" }, both).key, "b");
  assert.equal(identify({ ...ask, born: "1990-01-01" }, both).key, null);
});
test("someone too young or too old to have played is ruled out", () => assert.equal(identify({ ...ask, season: 2015 }, [who("a", { born: "2006-02-02" })]).key, null));
test("the same club at the same time is enough", () => assert.equal(identify({ ...ask, nation: null, team: 1, sameTime: true }, [who("a")]).key, "a"));
test("a short name joins only inside the same club and line", () => {
  const gabriels = [who("m", { name: "Gabriel Magalhães" }), who("j", { name: "Gabriel Jesus", line: "FWD" })], short = { name: "Gabriel", nation: null, born: null, team: 1, line: "DEF", sameTime: true };
  assert.equal(identify(short, gabriels).key, "m");
  assert.equal(identify({ ...short, team: 2 }, gabriels).key, null);
  assert.equal(identify({ ...short, name: "B.Fernandes", line: "MID" }, [who("b", { name: "Bruno Fernandes", line: "MID" }), who("o", { name: "Mateus Fernandes", line: "MID" })]).key, "b");
  assert.equal(identify({ ...short, name: "Saka", line: "MID" }, [who("s", { name: "Bukayo Saka", line: "FWD" })]).key, "s");
  assert.equal(identify({ ...short, name: "Hernandez" }, [who("a", { name: "Lucas Hernández" }), who("b", { name: "Theo Hernández" })]).key, null);
});
test("longer forms of a name match, different first names don't", () => {
  assert.ok(sameName("Lamine Yamal Nasraoui Ebana", "Lamine Yamal"));
  assert.ok(sameName("Ibrahima Konaté", "Ibrahima Konate"));
  assert.ok(!sameName("Lucas Hernández", "Theo Hernández"));
  assert.ok(!sameName("Rodrigo Hernández Cascante", "Rodri"));
});

// ---- words and providers ----
test("the comparison names what each player is better at instead of one winner", () => {
  const p = (name: string, score: number) => ({ name, scored: { score } as never }), t = words([p("Ann", 71), p("Bea", 60)], [{ name: "Duels", weight: 20, scores: [80, 50] }, { name: "Passing", weight: 10, scores: [30, 70] }, { name: "Aerial duels", weight: 10, scores: [50, 54] }]).join(" ");
  assert.match(t, /Choose Ann for duels/); assert.match(t, /Choose Bea for passing/); assert.match(t, /About level on aerial duels/);
  assert.match(words([p("Ann", 61), p("Bea", 60)], [])[0], /little between Ann and Bea/);
});
test("figures a provider leaves empty stay out", () => {
  const x = { team: { id: 1, name: "X" }, league: { id: 39 }, games: { minutes: 900, lineups: 10, position: "Defender" }, goals: { total: null, conceded: 0, assists: 2, saves: null }, passes: { total: 500, key: null }, tackles: { total: 0 }, dribbles: { attempts: null, success: null }, fouls: { committed: 3 } };
  assert.deepEqual(apiTotals(x), { assists: 2, passes: 500, tackles: 0, fouls: 3 });
});

test("season estimate: a goal against better defences counts for more, and no games gives nothing", () => {
  assert.ok(fairGoals([{ n: 10, defence: 0.2 }], 15) > fairGoals([{ n: 10, defence: -0.4 }], 15));
  assert.equal(fairGoals([{ n: 6, defence: 0 }, { n: 4, defence: 0 }], 20), 0.5);
  assert.equal(fairGoals([{ n: 0, defence: 1 }], 0), 0);
});
test("season estimate: the fit finds a known rule", () => {
  const rows = Array.from({ length: 60 }, (_, i) => { const a = Math.sin(i), b = Math.cos(i * 1.7); return { x: [1, a, b], y: 50 + 8 * a - 3 * b }; }), w = fit(rows, 0);
  [50, 8, -3].forEach((v, i) => assert.ok(Math.abs(w[i] - v) < 1e-6));
  assert.equal(matchWord(0.81), "closely"); assert.equal(matchWord(0.24), "only loosely");
});
