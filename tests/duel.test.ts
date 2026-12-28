import { swapInto } from "../src/lib/platform/squadRoles.ts";
import assert from "node:assert/strict";
import { europeanCups } from "../src/lib/platform/sources/wikipedia.ts";
import { badgesIn, theirSeason } from "../src/lib/platform/sources/badges.ts";
import { test } from "node:test";
import { eventRole } from "../src/lib/platform/sources/statsbomb.ts";
import { isRegular, MEASURES, orderBy, standings, type Candidate } from "../src/lib/platform/best.ts";
import { matchPlayer, splitPair, tally, type TeamHit } from "../src/lib/platform/duel.ts";
import { expectedGoals, rateClubs, resultChances } from "../src/lib/platform/model/clubRatings.ts";
import { parseMatchBoxes } from "../src/lib/platform/sources/wikipediaCups.ts";
import { cupDate, parseCupText } from "../src/lib/platform/sources/europe.ts";
import { grid, parseCareer, parsePlayer, parseSeason, parseSquad, plain } from "../src/lib/platform/sources/wikipedia.ts";
import { pairByRole, pairByShirt, rolesFrom, type Role } from "../src/lib/platform/squadRoles.ts";

const club = (id: number, name: string): TeamHit => ({ id, name, country: "X", crest: null });
const CLUBS = [club(1, "arsenal"), club(2, "barcelona"), club(3, "real madrid"), club(4, "man united")];
const find = (q: string) => CLUBS.filter((c) => q.trim() && c.name.startsWith(q.trim().toLowerCase()));

test("search: every way of naming two teams finds both", () => {
  for (const q of ["Arsenal versus Barcelona", "arsenal v barcelona", "Arsenal vs. Barcelona", "arsenal against barcelona", "arsenal barcelona", "arsenal - barcelona"]) assert.deepEqual(splitPair(q, find)?.map((l) => l[0]?.id), [1, 2], q);
  assert.deepEqual(splitPair("real madrid man united", find)?.map((l) => l[0]?.id), [3, 4]);
  assert.equal(splitPair("real madrid", find), null);
  assert.deepEqual(splitPair("arsenal v ", find)?.map((l) => l.length), [1, 0]);
});

test("head to head: counted from the first club's side, home or away", () => {
  const m = (h: number, hg: number, ag: number) => ({ home: { id: h }, hg, ag });
  assert.deepEqual(tally([m(1, 2, 1), m(2, 4, 1), m(2, 2, 2)], 1), { home: 1, draw: 1, away: 1, hg: 5, ag: 7 });
});

test("europe: dates without a year follow the season", () => {
  assert.equal(cupDate("Tue Sep 16 2025", 2025), "2025-09-16");
  assert.equal(cupDate("Tue Feb 17", 2025), "2026-02-17");
});

test("europe: extra time and penalties don't change the score", () => {
  const { matches } = parseCupText("= UEFA Champions League 2023/24\n\n▪ Round of 16\n  Tue Mar 12 2024\n    21.00  Arsenal FC (ENG)  v  FC Porto (POR)  1-0 a.e.t. (1-0, 1-0), 4-2 pen.\n", 2023);
  for (const m of matches) { assert.equal(m.hg + m.ag, 1); assert.equal(m.homeCode, "ENG"); }
});

test("squad roles: main role first, a bare 'defender' can cover the back line", () => {
  assert.deepEqual(rolesFrom("Right winger, attacking midfielder", "FWD"), ["RW", "AM"]);
  assert.deepEqual(rolesFrom("Winger", "FWD"), ["RW", "LW"]);
  assert.deepEqual(rolesFrom("Midfielder, left-back", "DEF"), ["LB", "CM"]);
  assert.deepEqual(rolesFrom("Defender", "DEF"), ["CB", "RB", "LB"]);
  assert.deepEqual(rolesFrom(null, "GKP"), ["GK"]);
});

const p = (name: string, roles: Role[], shirt: number | null = null) => ({ name, roles, shirt });
test("opposite numbers: nobody appears twice", () => {
  const a = [p("Keeper", ["GK"]), p("CB1", ["CB", "RB"]), p("CB2", ["CB"]), p("CB3", ["CB", "RB", "LB"]), p("W1", ["RW", "LW"]), p("W2", ["RW", "LW"]), p("Nine", ["ST"])];
  const b = [p("K", ["GK"]), p("R", ["RB"]), p("L", ["LB"]), p("W", ["LW"])];
  const all = pairByRole(a, b), home = all.flatMap((r) => r.pairs.map((x) => x[0]?.name)).filter(Boolean);
  assert.equal(new Set(home).size, a.length);
  assert.equal(home.length, a.length);
  // The spare centre-back covers, not one of the first two.
  assert.equal(all.find((r) => r.role === "RB")!.pairs[0][0]!.name, "CB3");
  // Two wingers with no side given take one side each.
  assert.equal(all.find((r) => r.role === "LW")!.pairs[0][0]!.name, "W2");
});

test("opposite numbers: shared shirts come before unmatched ones", () => {
  const l = pairByShirt([p("A", ["GK"], 1), p("B", ["ST"], 9)], [p("C", ["ST"], 9), p("D", ["CB"], 4)]);
  assert.deepEqual(l.map((x) => x.shirt), [9, 1, 4]);
});

test("players: a short name only matches when it can mean one person", () => {
  const l = [{ name: "B.Fernandes" }, { name: "Saka" }, { name: "Gabriel" }];
  assert.equal(matchPlayer("Bruno Fernandes", l)?.name, "B.Fernandes");
  assert.equal(matchPlayer("Mateus Fernandes", l), null);
  assert.equal(matchPlayer("Gabriel Magalhães", [...l, { name: "G.Magalhães" }]), null);
});

test("wikipedia: loaned-out players aren't in the squad", () => {
  const row = (n: number) => `{{Fs player|no=${n}|nat=ENG|pos=MF|name=[[Player ${n}]]}}`, list = (from: number) => `{{Fs start}}\n${Array.from({ length: 12 }, (_, i) => row(from + i)).join("\n")}\n{{Fs end}}`;
  const l = parseSquad(`===Out on loan===\n${list(50)}\n===First-team squad===\n${list(1)}`);
  assert.equal(l.length, 12);
  assert.deepEqual(l[0], { shirt: 1, name: "Player 1", position: "MID", nation: "ENG", page: "Player 1" });
});

test("wikipedia: caps come from the senior side only", () => {
  const r = parsePlayer("{{Infobox football biography|birth_date={{birth date and age|2001|9|5|df=y}}|position=[[Winger (association football)|Winger]]|years1=2018–|clubs1=[[Arsenal F.C.|Arsenal]]|caps1=200|goals1=50|nationalyears1=2018–|nationalteam1=[[England national under-21 football team|England U21]]|nationalcaps1=9}}", "Arsenal F.C.");
  assert.equal(r.born, "2001-09-05");
  assert.equal(r.apps, 200);
  assert.equal(r.since, 2018);
  assert.equal(r.caps, null);
});

test("wikipedia: season table reads the league column and adds substitute games", () => {
  const t = "{{Efs start|[[2026–27 La Liga|La Liga]]|[[Copa del Rey]]}}\n{{Efs player|no=1|pos=GK|nat=BEL|name=[[Thibaut Courtois]] |17|0|3|0}}\n{{Efs player2|no=9|name=[[Someone Else (footballer)|Someone]]|7+1|2|0|1}}";
  assert.deepEqual(parseSeason(t), [{ page: "Thibaut Courtois", name: "Thibaut Courtois", apps: 17, goals: 0, europe: null }, { page: "Someone Else (footballer)", name: "Someone", apps: 8, goals: 2, europe: null }]);
  // A table that opens with a cup isn't league form.
  assert.deepEqual(parseSeason(t.replace("[[2026–27 La Liga|La Liga]]", "FA Cup")), []);
});

const CAREER = `==Career statistics==
{| class="wikitable"
!rowspan=2|Club
!rowspan=2|Season
!colspan=3|League
!colspan=2|Cup
|-
!Division!!Apps!!Goals!!Apps!!Goals
|-
|[[Leeds United F.C.|Leeds United]]
|2025–26
|[[Premier League]]
|30||4||1||0
|-
|rowspan="2"|[[FC Barcelona|Barcelona]]
|[[2025–26 FC Barcelona season|2025–26]]
|La Liga
|29||2||3||0
|-
|[[2026–27 FC Barcelona season|2026–27]]
|La Liga
|17{{efn|One as a substitute}}||1||0||0
|}`;
test("wikipedia: career table finds this season at this club, even under a spanning cell", () => {
  assert.deepEqual(parseCareer(CAREER, "2026–27", "FC Barcelona"), { apps: 17, goals: 1, europe: null });
  assert.equal(parseCareer(CAREER, "2025–26", "Real Madrid CF"), null);
  assert.equal(parseCareer("no table", "2026–27", "FC Barcelona"), null);
  assert.deepEqual(grid(CAREER.slice(CAREER.indexOf("{|"))).at(-1)!.slice(0, 2).map((c) => plain(c)), ["Barcelona", "2026–27"]);
});

test("ratings: the better club rates higher, and home advantage goes on neutral ground", () => {
  const m = Array.from({ length: 60 }, (_, i) => ({ date: `2020-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, home: i % 2 ? 1 : 2, away: i % 2 ? 2 : 1, hg: i % 2 ? 3 : 0, ag: i % 2 ? 0 : 3, hc: "A", ac: "A", comp: "ENG1", tier: 1, neutral: false }));
  const s = rateClubs(m);
  assert.ok(s.clubs.get(1)!.attack > s.clubs.get(2)!.attack && s.clubs.get(1)!.defence > s.clubs.get(2)!.defence);
  const even = { attack: 0.5, defence: 0.5 }, base = Math.log(1.3), home = expectedGoals(even, even, base, false), flat = expectedGoals(even, even, base, true);
  assert.ok(home[0] > home[1]);
  assert.ok(Math.abs(flat[0] - flat[1]) < 1e-9);
  const c = resultChances(...home);
  assert.ok(Math.abs(c[0] + c[1] + c[2] - 1) < 1e-6 && c[0] > c[2]);
});

test("best: one recorded figure decides the order, and a missing figure is never nought", () => {
  const who = (name: string, values: Candidate["values"]): Candidate => ({ facts: [], standing: null, key: name, name, team: "", teamId: 1, crest: null, league: "", country: "", photo: null, credit: null, role: "RW", spots: ["RW"], compare: null, values });
  // December 2026: 12 goals in 15 games against 6 in 14.
  const l = [who("Nusa", { goalsPerGame: 6 / 14, conceded: 1 }), who("Yamal", { goalsPerGame: 12 / 15, conceded: 0.5 }), who("Unknown", {})];
  assert.deepEqual(orderBy(l, "goalsPerGame").map((x) => x.name), ["Yamal", "Nusa"]);
  assert.deepEqual(orderBy(l, "conceded").map((x) => x.name), ["Yamal", "Nusa"]); // fewer is better
  for (const r of ["GK", "CB", "RB", "LB", "DM", "CM"] as const) assert.equal(MEASURES.record[r]?.[0], "estimate"); // goals alone never decide these
  assert.deepEqual(MEASURES.record.GK, ["estimate"]);
  for (const r of ["CB", "DEF"] as const) assert.equal(MEASURES.fpl[r]?.[0], "estimate"); // the most tackles doesn't make the best defender
});

test("best: every StatsBomb position lands in one role", () => {
  const map: [string, Role][] = [["Goalkeeper", "GK"], ["Left Center Back", "CB"], ["Center Back", "CB"], ["Right Wing Back", "RB"], ["Left Back", "LB"], ["Center Defensive Midfield", "DM"], ["Right Center Midfield", "CM"], ["Left Attacking Midfield", "AM"], ["Left Midfield", "LW"], ["Right Wing", "RW"], ["Left Center Forward", "ST"]];
  for (const [a, b] of map) assert.equal(eventRole(a), b, a);
  assert.equal(eventRole(null), null);
});

test("best: a squad player who rarely plays is never ranked", () => {
  assert.equal(isRegular(11, 18), false); // Dumfries, December 2026
  assert.equal(isRegular(17, 18), true);
  assert.equal(isRegular(null, 18), false); // no record is not the same as playing
  assert.equal(isRegular(17, 18, 4), false); // 17 games but 4 starts
  assert.equal(isRegular(3, 3), false);
});

test("badges: only TheSportsDB images are taken, and seasons are renamed", () => {
  const ok = "https://r2.thesportsdb.com/images/media/team/badge/a.png";
  assert.deepEqual([...badgesIn([{ strHomeTeam: "Barcelona", strHomeTeamBadge: ok, strAwayTeam: "X", strAwayTeamBadge: "https://evil.example/x.png" }])], [["Barcelona", ok + "/small"]]);
  assert.equal(theirSeason("2026-27"), "2026-2027");
  assert.equal(theirSeason("2026-27", 1), "2025-2026");
  assert.equal(theirSeason("2026"), "2026");
});

test("wikipedia: European games are read apart from the league", () => {
  const t = "{{Efs start|[[2026–27 La Liga|La Liga]]|[[2026–27 Copa del Rey|Copa del Rey]]|[[2026–27 UEFA Champions League|Champions League]]|[[Supercopa]]}}\n{{Efs player2|no=10|name=[[Kylian Mbappé]]|18|17|0|0|6|8|0|0}}";
  assert.deepEqual(parseSeason(t), [{ page: "Kylian Mbappé", name: "Kylian Mbappé", apps: 18, goals: 17, europe: { apps: 6, goals: 8 } }]);
  const c = CAREER.replace("!colspan=2|Cup\n", "!colspan=2|Cup\n!colspan=2|Continental\n").replace("Apps!!Goals!!Apps!!Goals", "Apps!!Goals!!Apps!!Goals!!Apps!!Goals").replace("||1||0||0\n|}", "||1||0||0||5{{efn|UCL}}||2\n|}");
  assert.deepEqual(parseCareer(c, "2026–27", "FC Barcelona"), { apps: 17, goals: 1, europe: { apps: 5, goals: 2 } });
  assert.deepEqual(europeanCups("{{Infobox\n| cup1 = [[Copa del Rey]]\n| cup3 = {{nowrap|[[UEFA Champions League]]}}\n}}"), ["Champions League"]);
});

test("swap: two players change places, and nobody is in two", () => {
  const p = { RB0: 1, RB1: 2, LB0: 3, CB0: null };
  assert.deepEqual(swapInto(p, "RB0", 2), { RB0: 2, RB1: 1, LB0: 3, CB0: null });
  assert.deepEqual(swapInto(p, "CB0", 3), { RB0: 1, RB1: 2, LB0: null, CB0: 3 });
  assert.deepEqual(swapInto(p, "LB0", 9), { RB0: 1, RB1: 2, LB0: 9, CB0: null });
});

test("league place: points, then goal difference, and none where a league has several tables", () => {
  const g = (team: number, gf: number, ga: number, comp = "ESP1") => ({ team, comp, gf, ga }), t = standings([g(1, 2, 0), g(2, 0, 2), g(3, 3, 0), g(4, 1, 1), g(9, 1, 0, "USA")]);
  assert.deepEqual(t.get("3|ESP1"), { place: 1, points: 3, played: 1 });
  assert.deepEqual([t.get("1|ESP1")!.place, t.get("4|ESP1")!.place, t.get("2|ESP1")!.place, t.get("9|USA")!.place], [2, 3, 4, null]);
});

test("finished matches are read from a Wikipedia season page, and nothing else", () => {
  const box = (score: string, more = "") => `{{#invoke:Football box|main\n|date = {{Start date|2026|12|9|df=y}}\n|time = 21:00&nbsp;{{small|(20:00 [[UTC+00:00|UTC+0]])}}\n|team1 = [[Arsenal F.C.|Arsenal]] {{fbaicon|ENG}}\n|score = ${score}\n|team2 = {{#invoke:flag|fbaicon|ESP}} [[Real Madrid CF|Real Madrid]]\n|goals1 = *[[Martin Ødegaard|Ødegaard]] {{goal|13}}${more}\n}}\n`;
  const [m, ...rest] = parseMatchBoxes(`==Matches==\n===Matchday 6===\n${box("2–4")}===Matchday 7===\n${box("v")}${box("")}`);
  assert.equal(rest.length, 0);
  assert.deepEqual([m.home, m.homeCode, m.away, m.awayCode, m.hg, m.ag, m.date, m.time, m.round, m.ending], ["Arsenal", "ENG", "Real Madrid", "ESP", 2, 4, "2026-12-09", "21:00", "League phase", null]);
  const [k] = parseMatchBoxes(`==Quarter-finals==\n${box("1−1", "\n|aet = yes\n|penaltyscore = 4–2")}`);
  assert.deepEqual([k.round, k.ending], ["Quarter-final", "pens 4-2"]);
});
