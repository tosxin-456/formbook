import assert from "node:assert/strict";
import { test } from "node:test";
import { int, parseCsv, price } from "../src/lib/platform/csv.ts";
import { openDatabase } from "../src/lib/platform/db.ts";
import { matchTeam, normaliseSeason, parseDate, seasonFromCode, splitSeason, zonedToUtc } from "../src/lib/platform/normalise.ts";
import { summariseEvents } from "../src/lib/platform/sources/statsbomb.ts";
import { Run, Store } from "../src/lib/platform/store.ts";

test("csv: BOM, quotes, blank lines and short rows", () => {
  const rows = parseCsv('\uFEFFDiv,Home,Note\r\nE0,Arsenal,"a, ""b"""\r\n,,\r\nE1,Hull\r\n');
  assert.deepEqual(rows, [{ Div: "E0", Home: "Arsenal", Note: 'a, "b"' }, { Div: "E1", Home: "Hull", Note: "" }]);
});

test("csv: a blank cell is missing, never zero", () => {
  assert.equal(int(""), null);
  assert.equal(int("0"), 0);
  assert.equal(int("-1"), null);
  assert.equal(int("2.5"), null);
  assert.equal(price("1"), null);
  assert.equal(price("2.10"), 2.1);
});

test("dates: UK and ISO forms, two-digit years, impossible days", () => {
  assert.equal(parseDate("14/08/93"), "1993-08-14");
  assert.equal(parseDate("21/08/2026"), "2026-08-21");
  assert.equal(parseDate("2026-08-21"), "2026-08-21");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate("nonsense"), null);
});

test("times: summer time and winter time convert correctly", () => {
  assert.equal(zonedToUtc("2026-08-21", "20:00", "Europe/London"), "2026-08-21T19:00:00.000Z");
  assert.equal(zonedToUtc("2026-12-26", "15:00", "Europe/London"), "2026-12-26T15:00:00.000Z");
  assert.equal(zonedToUtc("2026-08-28", "20:30", "Europe/Berlin"), "2026-08-28T18:30:00.000Z");
});

test("seasons", () => {
  assert.equal(seasonFromCode("9900"), "1999-00");
  assert.equal(normaliseSeason("2025/2026"), "2025-26");
  assert.equal(normaliseSeason("2026"), "2026");
  assert.equal(splitSeason("2026-06-30"), "2025-26");
});

test("teams: provider spellings map to one club, doubtful ones are refused", () => {
  const c = ["Man United", "Man City", "Sheffield United", "Sheffield Weds", "Nott'm Forest", "Bristol City", "Bristol Rvs", "M'gladbach", "Ath Madrid"].map((name) => ({ name }));
  assert.equal(matchTeam("Manchester United FC", c)?.name, "Man United");
  assert.equal(matchTeam("Manchester City FC", c)?.name, "Man City");
  assert.equal(matchTeam("Sheffield Wednesday FC", c)?.name, "Sheffield Weds");
  assert.equal(matchTeam("Bristol City FC", c)?.name, "Bristol City");
  assert.equal(matchTeam("Borussia Mönchengladbach", c)?.name, "M'gladbach");
  assert.equal(matchTeam("Club Atlético de Madrid", c)?.name, "Ath Madrid");
  assert.equal(matchTeam("Sheffield", c), null);
  assert.equal(matchTeam("Real Oviedo", c), null);
});

function setup() {
  const db = openDatabase(":memory:");
  const store = new Store(db);
  const a = store.canonicalTeam("England", "Arsenal", "football-data-uk"), b = store.canonicalTeam("England", "Chelsea", "football-data-uk");
  const base = { competitionId: "ENG1", season: "2026-27", homeId: a, awayId: b };
  return { db, store, base, count: () => (db.prepare("SELECT count(*) AS n FROM fixtures").get() as { n: number }).n };
}

test("store: importing twice changes nothing", () => {
  const { db, store, base, count } = setup();
  const run = new Run(db, "football-data-uk", "t");
  const first = store.upsertFixture(run, { ...base, date: "2026-09-01", hg: 1, ag: 0 });
  assert.equal(store.upsertFixture(run, { ...base, date: "2026-09-01", hg: 1, ag: 0 }), first);
  assert.equal(count(), 1);
  assert.equal(run.duplicates, 1);
});

test("store: a postponed league match moves instead of duplicating", () => {
  const { db, store, base, count } = setup();
  const id = store.upsertFixture(new Run(db, "openfootball", "t"), { ...base, date: "2026-09-01" });
  store.upsertFixture(new Run(db, "football-data-uk", "t"), { ...base, date: "2026-11-20", hg: 2, ag: 2 });
  assert.equal(count(), 1);
  assert.deepEqual({ ...db.prepare("SELECT date, status, hg FROM fixtures WHERE id = ?").get(id) }, { date: "2026-11-20", status: "finished", hg: 2 });
});

test("store: leagues that meet twice at the same ground keep both matches", () => {
  const { db, store, base, count } = setup();
  const run = new Run(db, "football-data-uk", "t");
  store.upsertFixture(run, { ...base, competitionId: "SCO1", date: "2026-09-01", hg: 1, ag: 0 });
  store.upsertFixture(run, { ...base, competitionId: "SCO1", date: "2027-03-01", hg: 0, ag: 0 });
  assert.equal(count(), 2);
});

test("store: when sources disagree the more reliable one wins and the clash is recorded", () => {
  const { db, store, base } = setup();
  const id = store.upsertFixture(new Run(db, "openfootball", "t"), { ...base, date: "2026-09-01", hg: 3, ag: 0 });
  store.upsertFixture(new Run(db, "football-data-uk", "t"), { ...base, date: "2026-09-01", hg: 2, ag: 0 });
  store.upsertFixture(new Run(db, "openfootball", "t"), { ...base, date: "2026-09-01", hg: 3, ag: 0 });
  assert.equal((db.prepare("SELECT hg FROM fixtures WHERE id = ?").get(id) as { hg: number }).hg, 2);
  const c = db.prepare("SELECT source, value, kept_source, kept_value FROM conflicts").all();
  assert.equal(c.length, 1);
  assert.deepEqual({ ...c[0] }, { source: "openfootball", value: "3-0", kept_source: "football-data-uk", kept_value: "2-0" });
});

test("predictions can be added but never edited or removed", () => {
  const { db, store, base } = setup();
  const id = store.upsertFixture(new Run(db, "football-data-uk", "t"), { ...base, date: "2026-09-01" });
  db.prepare("INSERT INTO model_versions VALUES ('v', '', '', 1, '{}', '{}')").run();
  db.prepare("INSERT INTO predictions (fixture_id, model_version, predicted_at, ph, pd, pa, lh, la, score_h, score_a, over25, btts, confidence, sources, detail) VALUES (?, 'v', '', .5, .3, .2, 1, 1, 1, 0, .5, .5, 50, '[]', '{}')").run(id);
  assert.throws(() => db.exec("UPDATE predictions SET ph = 0.9"), /append-only/);
  assert.throws(() => db.exec("DELETE FROM predictions"), /append-only/);
});

test("event data: shots, box entries and pressures are counted from raw events", () => {
  const base = { possession_team: { name: "A" }, possession: 1, minute: 10, period: 1, team: { name: "A" } };
  const { shots, teams } = summariseEvents([
    { ...base, type: { name: "Pass" }, location: [90, 40], pass: { end_location: [108, 40] } },
    { ...base, type: { name: "Pass" }, location: [50, 40], pass: { end_location: [60, 40], outcome: { name: "Incomplete" } } },
    { ...base, type: { name: "Shot" }, location: [108, 40], player: { id: 1, name: "P" }, shot: { statsbomb_xg: 0.4, outcome: { name: "Goal" }, type: { name: "Open Play" } } },
    { ...base, type: { name: "Pressure" }, team: { name: "B" }, location: [85, 20] },
    { ...base, period: 5, type: { name: "Shot" }, location: [108, 40], shot: { statsbomb_xg: 0.78, outcome: { name: "Goal" }, type: { name: "Penalty" } } },
  ]);
  assert.equal(shots.length, 1);
  assert.equal(teams.get("A")!.passes, 2);
  assert.equal(teams.get("A")!.completed, 1);
  assert.equal(teams.get("A")!.boxEntries, 1);
  assert.equal(teams.get("B")!.highPressures, 1);
});

test("player totals come out of raw events", async () => {
  const { summariseEvents, minutesPlayed } = await import("../src/lib/platform/sources/statsbomb.ts");
  const ev = (type: string, id: number, extra: object = {}, more: object = {}) => ({ type: { name: type }, team: { name: "A" }, possession_team: { name: "A" }, possession: 1, minute: 10, period: 1, location: [90, 40] as [number, number], player: { id, name: `P${id}` }, ...extra, ...more });
  const { players, end } = summariseEvents([
    ev("Pass", 1, { id: "k", pass: { end_location: [110, 40] as [number, number], goal_assist: true } }),
    ev("Shot", 2, { shot: { statsbomb_xg: 0.4, outcome: { name: "Goal" }, type: { name: "Open Play" }, key_pass_id: "k" } }),
    ev("Shot", 2, { shot: { statsbomb_xg: 0.78, outcome: { name: "Goal" }, type: { name: "Penalty" } } }, { minute: 94, period: 2 }),
    ev("Shot", 2, { shot: { statsbomb_xg: 0.78, outcome: { name: "Goal" }, type: { name: "Penalty" } } }, { minute: 120, period: 5 }),
  ]);
  assert.equal(end, 94);
  assert.deepEqual([players.get(2)!.goals, players.get(2)!.penalties, players.get(2)!.npXg], [2, 1, 0.4]);
  assert.deepEqual([players.get(1)!.assists, players.get(1)!.keyPasses, players.get(1)!.xa, players.get(1)!.boxEntries], [1, 1, 0.4, 1]);
  assert.equal(minutesPlayed([{ from: "00:00", to: "60:30" }], 94), 60.5);
  assert.equal(minutesPlayed([{ from: "60:30", to: "70:00" }, { from: "70:00", to: null }], 94), 33.5);
  assert.equal(minutesPlayed([{ from: "00:00", to: null }, { from: "46:00", to: null }], 94), 94);
});

test("scorers are added up without own goals, and land on the right team", async () => {
  const { countScorers } = await import("../src/lib/platform/sources/schedules.ts");
  const g = (h: number, a: number, id: number, x: object = {}) => ({ scoreTeam1: h, scoreTeam2: a, goalGetterID: id, goalGetterName: `P${id}`, isPenalty: false, isOwnGoal: false, ...x });
  const r = countScorers([{ home: "H", away: "V", goals: [g(1, 1, 8), g(1, 0, 7, { isPenalty: true }), g(2, 1, 9, { isOwnGoal: true }), g(3, 1, 7)] }]);
  assert.deepEqual(r.map((p) => [p.id, p.team, p.goals, p.penalties]), [[7, "H", 2, 1], [8, "V", 1, 0]]);
});

test("positions from different providers land in the same four groups", async () => {
  const { positionGroup } = await import("../src/lib/platform/normalise.ts");
  assert.deepEqual(["Goalkeeper", "Left Wing Back", "Defence", "Center Attacking Midfield", "Left Wing", "Offence", "Attacker", null].map(positionGroup), ["GKP", "DEF", "DEF", "MID", "FWD", "FWD", "FWD", null]);
});

test("a club's full name finds its short football-data.co.uk name", async () => {
  const { knownName } = await import("../src/lib/platform/normalise.ts");
  assert.equal(knownName("Sporting Gijón"), "Sp Gijon");
  assert.equal(knownName("Mönchengladbach"), "M'gladbach");
});
