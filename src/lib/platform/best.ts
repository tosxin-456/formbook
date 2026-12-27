// Who leads each position. Lists are ordered by one recorded figure that the reader can see and change. The one
// exception is "overall", which uses a tested estimate (scoring/season.ts) and says so wherever it is shown.
import { getDb } from "./db.ts";
import { matchPlayer } from "./duel.ts";
import { fold } from "./normalise.ts";
import { COMPETITIONS } from "./registry.ts";
import { all, untilNextImport } from "./queries.ts";
import { eventRole } from "./sources/statsbomb.ts";
import { modelOf } from "./scoring/metrics.ts";
import { getEntries } from "./scoring/data.ts";
import { fullEstimates, getSeasonModel, matchWord, seasonEstimator, type SeasonRecord } from "./scoring/season.ts";
import { ROLES, rolesFrom, type Line, type Role } from "./squadRoles.ts";

export type Spot = Line | Role;
export const SPOTS: { id: Spot; name: string; line: Line }[] = [
  { id: "GKP", name: "Goalkeepers", line: "GKP" },
  { id: "DEF", name: "All defenders", line: "DEF" }, { id: "RB", name: "Right-back", line: "DEF" }, { id: "CB", name: "Centre-back", line: "DEF" }, { id: "LB", name: "Left-back", line: "DEF" },
  { id: "MID", name: "All midfielders", line: "MID" }, { id: "DM", name: "Defensive (CDM)", line: "MID" }, { id: "CM", name: "Central (CM)", line: "MID" }, { id: "AM", name: "Attacking (CAM)", line: "MID" },
  { id: "FWD", name: "All forwards", line: "FWD" }, { id: "LW", name: "Left wing (LW)", line: "FWD" }, { id: "RW", name: "Right wing (RW)", line: "FWD" }, { id: "ST", name: "Striker (ST)", line: "FWD" },
];
export const lineOf = (r: Role): Line => (r === "GK" ? "GKP" : r === "RB" || r === "CB" || r === "LB" ? "DEF" : r === "DM" || r === "CM" || r === "AM" ? "MID" : "FWD");

export type StatId = "saveShare" | "passing" | "tackles" | "interceptions" | "pressures" | "boxEntries" | "keyPasses" | "xa" | "assists" | "dribbles" | "goals" | "xg" | "shots" | "goalsAssists" | "actions" | "recoveries" | "conceded" | "prevented" | "cleanSheets" | "saves" | "leagueGoals" | "goalsPerGame" | "europeGoals" | "estimate" | "score";
export const STATS: Record<StatId, { name: string; short: string; digits?: number; share?: boolean; low?: boolean; signed?: boolean }> = {
  estimate: { name: "Overall estimate", short: "estimated, out of 100", digits: 0 }, score: { name: "Position score", short: "out of 100", digits: 0 },
  saveShare: { name: "Shots on target kept out", short: "of shots on target kept out", share: true }, passing: { name: "Passes completed", short: "of passes completed", share: true },
  tackles: { name: "Tackles per 90 minutes", short: "tackles per 90" }, interceptions: { name: "Interceptions per 90 minutes", short: "interceptions per 90" }, pressures: { name: "Pressures per 90 minutes", short: "pressures per 90" },
  boxEntries: { name: "Balls into the box per 90 minutes", short: "balls into the box per 90" }, keyPasses: { name: "Chances created per 90 minutes", short: "chances created per 90" }, xa: { name: "Expected assists per 90 minutes", short: "expected assists per 90" }, assists: { name: "Assists per 90 minutes", short: "assists per 90" },
  dribbles: { name: "Successful dribbles per 90 minutes", short: "successful dribbles per 90" }, goals: { name: "Goals per 90 minutes", short: "goals per 90" }, xg: { name: "Expected goals per 90 minutes", short: "expected goals per 90" }, shots: { name: "Shots per 90 minutes", short: "shots per 90" }, goalsAssists: { name: "Goals and assists per 90 minutes", short: "goals and assists per 90" },
  actions: { name: "Tackles, blocks, clearances and interceptions per 90 minutes", short: "defensive actions per 90" }, recoveries: { name: "Balls won back per 90 minutes", short: "balls won back per 90" }, conceded: { name: "Goals conceded per 90 minutes while playing", short: "conceded per 90 while playing", low: true },
  prevented: { name: "Goals prevented: expected minus conceded", short: "goals prevented", signed: true }, cleanSheets: { name: "Clean sheets", short: "clean sheets", digits: 0 }, saves: { name: "Saves", short: "saves", digits: 0 },
  leagueGoals: { name: "League goals this season", short: "league goals", digits: 0 }, europeGoals: { name: "Goals in European competitions this season", short: "goals in Europe", digits: 0 }, goalsPerGame: { name: "Goals per league game played", short: "goals per game" },
};
export const showStat = (id: StatId, v: number): string => { const s = STATS[id]; return s.share ? `${(100 * v).toFixed(1)}%` : `${s.signed && v > 0 ? "+" : ""}${v.toFixed(s.digits ?? 2)}`; };
type Measures = Partial<Record<Role | Line, StatId[]>>;
const both = (l: StatId[], ...r: (Role | Line)[]) => Object.fromEntries(r.map((x) => [x, l])) as Measures;
/** What each position can be ordered by, main figure first. A position that isn't listed has no fitting figure on record. */
export const MEASURES: Record<Basis, Measures> = {
  events: { GK: ["score", "saveShare", "passing"], ...both(["score", "interceptions", "tackles", "passing", "pressures"], "CB", "DEF"), ...both(["score", "tackles", "interceptions", "boxEntries", "xa", "passing"], "RB", "LB"), DM: ["score", "tackles", "interceptions", "passing", "pressures", "keyPasses"], ...both(["score", "keyPasses", "assists", "dribbles", "passing", "boxEntries", "xa", "tackles", "interceptions"], "CM", "MID"), AM: ["score", "xa", "assists", "dribbles", "keyPasses", "goals", "xg"], ...both(["score", "goalsAssists", "goals", "assists", "dribbles", "xg", "xa", "keyPasses"], "LW", "RW"), ...both(["score", "goals", "assists", "dribbles", "xg", "shots"], "ST", "FWD") },
  fpl: { GK: ["estimate", "prevented", "conceded", "cleanSheets", "saves"], ...both(["estimate", "actions", "tackles", "conceded", "cleanSheets", "goalsAssists"], "CB", "DEF"), ...both(["estimate", "tackles", "actions", "conceded", "assists", "xa"], "RB", "LB"), DM: ["estimate", "tackles", "recoveries", "actions", "xa"], CM: ["estimate", "xa", "assists", "goalsAssists", "tackles", "recoveries"], ...both(["estimate", "goalsAssists", "goals", "assists", "xa", "xg"], "AM", "MID", "LW", "RW", "FWD"), ST: ["estimate", "goals", "assists", "goalsAssists", "xg", "xa"] },
  record: { ...both(["estimate"], "GK", "GKP"), ...both(["estimate", "goalsPerGame", "leagueGoals", "europeGoals"], "CB", "LB", "RB", "DEF", "DM", "CM", "AM", "MID", "LW", "RW", "ST", "FWD") },
  model: { ...both(["estimate"], "GK", "GKP"), ...both(["estimate", "goalsPerGame", "leagueGoals", "europeGoals"], "CB", "LB", "RB", "DEF", "DM", "CM", "AM", "MID", "LW", "RW", "ST", "FWD") },
};
MEASURES.events.GKP = MEASURES.events.GK; MEASURES.fpl.GKP = MEASURES.fpl.GK;

/** Someone has to play this share of his club's league games to be ranked at all. Starts are used where a source counts them. */
export const REGULAR = 2 / 3;
export const isRegular = (games: number | null, clubGames: number, starts: number | null = null): boolean => clubGames >= 5 && (starts ?? games) != null && (starts ?? games)! >= clubGames * REGULAR;

/** Where a club is in its league, counted from results. No place for leagues that don't use one single table. */
export interface Standing { place: number | null; points: number; played: number }
const SPLIT = new Set(["ARG", "USA", "MEX"]);
export function standings(rows: { team: number; comp: string; gf: number; ga: number }[]): Map<string, Standing> {
  const t = new Map<string, { comp: string; points: number; played: number; diff: number; gf: number }>();
  for (const r of rows) { const k = `${r.team}|${r.comp}`, x = t.get(k) ?? { comp: r.comp, points: 0, played: 0, diff: 0, gf: 0 }; x.played++; x.points += r.gf > r.ga ? 3 : r.gf === r.ga ? 1 : 0; x.diff += r.gf - r.ga; x.gf += r.gf; t.set(k, x); }
  const all = [...t.values()], better = (a: typeof all[number], b: typeof all[number]) => a.points - b.points || a.diff - b.diff || a.gf - b.gf;
  return new Map([...t].map(([k, x]) => [k, { place: SPLIT.has(x.comp) ? null : 1 + all.filter((y) => y.comp === x.comp && better(y, x) > 0).length, points: x.points, played: x.played }]));
}

export interface Ranked { standing: Standing | null; facts: string[]; key: string; name: string; team: string; teamId: number | null; crest: string | null; league: string; country: string; photo: string | null; credit: string | null; role: Role; spots: Role[]; value: number; values: Partial<Record<StatId, number>>; compare: string | null; season?: SeasonRecord }
export type Basis = "record" | "fpl" | "events" | "model";
export interface Scope { id: string; label: string; group: "Overall" | "Now" | "One league now" | "Counted on the pitch"; basis: Basis; note: string; players: number }
export interface BestList { scopes: Scope[]; scope: Scope; spot: Spot; rows: Ranked[]; pool: number; by: StatId | null; measures: StatId[]; leaders: Partial<Record<Role, Ranked>>; missing: string[];
  /** Positions this list has no figure for, shown from the Premier League's own count instead. */
  borrowed: Role[]; from: Scope;
  /** The player someone searched for, and his place, even when he is below the rows shown. */
  found: { place: number; row: Ranked } | null }

export type Candidate = Omit<Ranked, "value">;
/** Left and right are judged alike, so they are compared with each other. */
const peers = (r: Role): Role => (r === "LB" ? "RB" : r === "LW" ? "RW" : r);
/** A "winger" or "full-back" with no side given counts on both. */
const spotsOf = (roles: Role[]): Role[] => (roles.length > 1 && peers(roles[0]) === peers(roles[1]) ? roles.slice(0, 2) : roles.slice(0, 1));
interface Pool { scope: Scope; people: Candidate[]; scored?: boolean }
/** Adds full position scores to a counted competition the first time someone looks at it, because working them all out takes seconds. */
function withScores(pool: Pool): Pool {
  if (pool.scope.basis !== "events" || pool.scored) return pool;
  const scores = new Map(getEntries(pool.scope.id).filter((e) => e.primary && e.scored.score != null).map((e) => [e.key, e.scored.score!]));
  for (const p of pool.people) if (scores.has(p.key)) p.values = { ...p.values, score: scores.get(p.key)! };
  pool.scored = true;
  return pool;
}
let kept: { stamp: string; at: number; pools: Map<string, Pool>; missing: string[] } | null = null;
type R = Record<string, string | number | null>;

/** Orders players by one figure. Anyone without it on record is left out, never counted as nought. */
export function orderBy(people: Candidate[], stat: StatId): Ranked[] {
  const way = STATS[stat].low ? 1 : -1;
  return people.flatMap((p) => { const v = p.values[stat]; return v == null || !Number.isFinite(v) ? [] : [{ ...p, value: v }]; }).sort((a, b) => way * (a.value - b.value) || a.name.localeCompare(b.name));
}

function load(): { pools: Map<string, Pool>; missing: string[] } | null {
  const db = getDb();
  if (!db) return null;
  const stamp = (db.prepare("SELECT (SELECT count(*) || max(fetched_at) FROM squads) || '|' || (SELECT count(*) FROM player_match) || '|' || COALESCE((SELECT max(updated_at) FROM player_stats), '') || '|' || COALESCE((SELECT max(date) FROM club_ratings), '') AS v").get() as { v: string }).v;
  // Squads arrive one by one during an import, so an answer up to a minute old is good enough.
  if (kept && (kept.stamp === stamp || Date.now() - kept.at < 60_000)) return kept;
  const pools = new Map<string, Pool>();

  // Squads now: every top flight whose squads have been read.
  const squads = all<R>(`WITH league AS (SELECT DISTINCT f.competition_id AS comp, t.id AS team FROM fixtures f JOIN competitions c ON c.id = f.competition_id JOIN teams t ON t.id IN (f.home_id, f.away_id) WHERE c.tier = 1 AND c.country NOT IN ('Europe', 'International') AND f.season = (SELECT max(season) FROM fixtures g WHERE g.competition_id = f.competition_id))
    SELECT p.*, l.comp, c.name AS league, c.country AS lcountry, t.display_name AS team, t.crest_url AS crest, q.europe FROM squad_players p JOIN squads q ON q.team_id = p.team_id JOIN league l ON l.team = p.team_id JOIN competitions c ON c.id = l.comp JOIN teams t ON t.id = p.team_id`);
  // Each club's league matches this season, to turn games played into a share.
  const games = untilNextImport("this season", () => all<{ comp: string; country: string; h: number; a: number; hg: number; ag: number }>("SELECT f.competition_id AS comp, c.country, f.home_id AS h, f.away_id AS a, f.hg, f.ag FROM (SELECT competition_id AS id, max(season) AS season FROM fixtures GROUP BY 1) x JOIN competitions c ON c.id = x.id JOIN fixtures f ON f.competition_id = x.id AND f.season = x.season WHERE c.tier = 1 AND c.country NOT IN ('Europe', 'International') AND f.status = 'finished'"));
  const played = new Map<string, number>();
  for (const g of games) for (const t of [g.h, g.a]) played.set(`${t}|${g.comp}`, (played.get(`${t}|${g.comp}`) ?? 0) + 1);
  const europe = untilNextImport("european", () => new Set(all<{ c: string }>("SELECT DISTINCT country AS c FROM teams WHERE id IN (SELECT home_id FROM fixtures f JOIN competitions k ON k.id = f.competition_id WHERE k.country = 'Europe' UNION SELECT away_id FROM fixtures f JOIN competitions k ON k.id = f.competition_id WHERE k.country = 'Europe')").map((r) => r.c)));
  const table = standings(games.flatMap((g) => [{ team: g.h, comp: g.comp, gf: g.hg, ga: g.ag }, { team: g.a, comp: g.comp, gf: g.ag, ga: g.hg }]));
  // The Premier League feed counts starts, which tells a regular from a substitute. Elsewhere only games are on record.
  const starts = new Map<number, { name: string; n: number }[]>();
  for (const r of all<R>("SELECT p.team_id AS team, p.name, s.starts AS n FROM player_stats s JOIN players p ON p.id = s.player_id WHERE p.source = 'fpl' AND s.starts IS NOT NULL AND s.season = (SELECT max(season) FROM player_stats)")) { const l = starts.get(r.team as number) ?? []; l.push({ name: r.name as string, n: r.n as number }); starts.set(r.team as number, l); }
  const people = squads.flatMap((p): (Candidate & { comp: string })[] => {
    const line = p.position as Line | null, roles = rolesFrom(p.roles as string | null, line), role = roles[0], id = p.team_id as number, sa = p.season_apps as number | null, games = played.get(`${id}|${p.comp}`) ?? 0;
    const began = starts.has(id) ? matchPlayer(p.name as string, starts.get(id)!)?.n ?? null : null;
    if (!role || sa == null || !isRegular(sa, games, began)) return [];
    const goals = p.season_goals as number | null, caps = p.caps as number | null;
    return [{ key: `${id}-${p.idx}`, comp: p.comp as string, name: p.name as string, team: p.team as string, teamId: id, crest: p.crest as string | null, league: p.league as string, country: p.lcountry as string, photo: p.photo as string | null, credit: p.photo_page as string | null, role, spots: spotsOf(roles), standing: table.get(`${id}|${p.comp}`) ?? null, compare: null,
      facts: [sa > games ? `${sa} league games` : `${sa} of ${games} league games`, ...(began != null ? [`${began} starts`] : []), ...(role !== "GK" && goals != null ? [`${goals} ${goals === 1 ? "league goal" : "league goals"}`] : []), ...(role !== "GK" && p.europe_apps && p.europe_goals != null ? [`${p.europe_goals} in ${p.europe_apps} ${p.europe} ${p.europe_apps === 1 ? "game" : "games"}`] : []), ...(caps != null ? [`${caps} ${caps === 1 ? "cap" : "caps"}`] : [])],
      season: goals == null && role !== "GK" ? undefined : { comp: p.comp as string, team: id, clubGames: games, apps: sa, goals: goals ?? 0, cupApps: (p.europe_apps as number | null) ?? 0, cupGoals: (p.europe_goals as number | null) ?? 0, cup: p.europe as string | null },
      values: { ...(goals == null ? {} : { leagueGoals: goals, goalsPerGame: goals / sa }), ...(p.europe_apps && p.europe_goals != null ? { europeGoals: p.europe_goals as number } : {}) } }];
  });
  // Leagues outside Europe never meet European ones in our results, so their clubs' strength can't be put on the same scale.
  const cups = new Map<string, Set<number>>();
  for (const p of people) if (p.season?.cup) cups.set(p.season.cup, (cups.get(p.season.cup) ?? new Set()).add(p.season.team));
  const estimate = seasonEstimator(cups);
  if (estimate) for (const p of people) if (p.season && europe.has(p.country)) { const v = estimate(p.role, p.season); if (v != null) p.values.estimate = v; }
  const NOTE = "Only players with a record of at least two-thirds of their club's league games this season (starts, in the Premier League). Outside the Premier League a game can mean coming off the bench, because no free source counts starts. Goals in European competitions are counted separately. Assists and dribbles aren't on record for these leagues. Goals are the only thing on the pitch these sources count. For European leagues we fill the gap with an estimate from our own model, which uses goals (worth more against better defences), games played and how strong the club is.";
  const clubs = new Map<string, number>();
  for (const k of played.keys()) { const c = k.split("|")[1]; clubs.set(c, (clubs.get(c) ?? 0) + 1); }
  // A league with half its squads read would rank half its players, so it waits until nearly all are in.
  const leagues = [...new Set(people.map((p) => p.comp))].filter((c) => new Set(squads.filter((p) => p.comp === c).map((p) => p.team_id)).size >= 0.85 * (clubs.get(c) ?? 1));
  const inEurope = people.filter((p) => europe.has(p.country) && leagues.includes(p.comp));
  const best = championsLeague(people);
  if (best) pools.set("overall", best);
  if (inEurope.length) pools.set("europe", { scope: { id: "europe", label: "Every European top flight together", group: "Now", basis: "record", note: `${NOTE} Leagues outside Europe have their own lists, because no results on record show how strong their clubs are next to European ones.`, players: inEurope.length }, people: inEurope });

  // The Premier League this season, with real performance numbers and Wikipedia's detailed positions.
  const eng = squads.filter((p) => p.comp === "ENG1"), byTeam = new Map<number, { name: string; row: R }[]>();
  for (const p of eng) { const l = byTeam.get(p.team_id as number) ?? []; l.push({ name: p.name as string, row: p }); byTeam.set(p.team_id as number, l); }
  const fpl = all<R>("SELECT p.id, p.name, p.position, p.photo_url AS photo, p.team_id AS teamId, t.display_name AS team, t.crest_url AS crest, s.* FROM player_stats s JOIN players p ON p.id = s.player_id JOIN teams t ON t.id = p.team_id WHERE p.source = 'fpl' AND s.season = (SELECT max(season) FROM player_stats) AND s.minutes >= 450 AND s.starts IS NOT NULL").flatMap((p): Candidate[] => {
    const squad = byTeam.get(p.teamId as number) ?? [], hit = squad.filter((x) => matchPlayer(x.name, [{ name: p.name as string }]) || fold(x.name) === fold(p.name as string)), line = p.position as Line, own = hit.length === 1 ? hit[0].row : null;
    if (!isRegular(null, played.get(`${p.teamId}|ENG1`) ?? 0, p.starts as number)) return [];
    const count = (k: string, one: string, many: string) => `${p[k]} ${p[k] === 1 ? one : many}`;
    const roles = own ? rolesFrom(own.roles as string | null, (own.position as Line | null) ?? line) : rolesFrom(null, line), role = roles[0], m = p.minutes as number, per = (k: string) => ((p[k] as number) / m) * 90;
    return [{ key: `fpl-${p.id}`, name: (own?.name as string) ?? (p.name as string), team: p.team as string, teamId: p.teamId as number, crest: p.crest as string | null, league: "Premier League", country: "England", photo: p.photo as string | null, credit: null, role, spots: spotsOf(roles), standing: table.get(`${p.teamId}|ENG1`) ?? null, facts: [`${p.starts} starts, ${m.toLocaleString("en-GB")} minutes`, ...(role === "GK" ? [count("saves", "save", "saves")] : [count("goals", "goal", "goals"), count("assists", "assist", "assists")]), ...(lineOf(role) === "DEF" || role === "GK" ? [count("clean_sheets", "clean sheet", "clean sheets")] : [])], compare: `${p.id}~ENG1~${p.season}`, values: { goals: per("goals"), assists: per("assists"), xg: per("xg"), xa: per("xa"), goalsAssists: per("goals") + per("assists"), cleanSheets: p.clean_sheets as number, saves: p.saves as number, ...(p.tackles != null && p.conceded != null ? { tackles: per("tackles"), actions: per("tackles") + per("cbi"), recoveries: per("recoveries"), conceded: per("conceded"), prevented: (p.xgc as number) - (p.conceded as number) } : {}) } }];
  });
  const starting = new Map(all<R>("SELECT 'fpl-' || p.id AS k, s.starts, s.saves, s.minutes, s.cbi FROM player_stats s JOIN players p ON p.id = s.player_id WHERE p.source = 'fpl' AND s.season = (SELECT max(season) FROM player_stats)").map((r) => [r.k as string, r]));
  fullEstimates(fpl.map((p) => { const r = starting.get(p.key)!, m = r.minutes as number, v = p.values; return { role: p.role, team: p.teamId!, share: (r.starts as number) / Math.max(1, played.get(`${p.teamId}|ENG1`) ?? 0), per90: { conceded: v.conceded ?? NaN, saves: ((r.saves as number) / m) * 90, tackles: v.tackles ?? NaN, cbi: r.cbi == null ? NaN : ((r.cbi as number) / m) * 90, recoveries: v.recoveries ?? NaN, goals: v.goals ?? NaN, xa: v.xa ?? NaN, assists: v.assists ?? NaN } }; })).forEach((v, i) => { if (v != null) fpl[i].values.estimate = v; });
  if (fpl.length) pools.set("fpl", { scope: { id: "fpl", label: "Premier League, this season's numbers", group: "Now", basis: "fpl", note: "This season's counts from the official Premier League fantasy feed, for players who started at least two-thirds of their club's league games. It doesn't count passes or mistakes leading to goals, so neither can be shown. The estimate is our own model, which weighs these counts by how well each one predicted a full score in 2015-16.", players: fpl.length }, people: fpl });
  const order = (c: string) => { const i = ["ENG1", "ESP1", "ITA1", "GER1", "FRA1"].indexOf(c); return i < 0 ? 9 : i; };
  for (const c of leagues.sort((a, b) => order(a) - order(b) || (COMPETITIONS.find((x) => x.id === a)?.country ?? a).localeCompare(COMPETITIONS.find((x) => x.id === b)?.country ?? b))) {
    const l = people.filter((p) => p.comp === c);
    if (l.length >= 30) pools.set(`now|${c}`, { scope: { id: `now|${c}`, label: `${l[0].country}: ${l[0].league}`, group: "One league now", basis: "record", note: NOTE, players: l.length }, people: l });
  }

  for (const [id, p] of untilNextImport("event pools", eventPools)) pools.set(id, p);
  const read = new Set(leagues), missing = COMPETITIONS.filter((c) => c.tier === 1 && !read.has(c.id)).map((c) => c.country);
  kept = { stamp, at: Date.now(), pools, missing };
  return kept;
}

/** Everyone who has played in this season's Champions League and is a regular in his own league, in order of the season estimate. */
function championsLeague(people: (Candidate & { comp: string })[]): Pool | null {
  // A club that dropped into another competition never reached the main stage of this one.
  const field = people.filter((p) => p.season?.cup === "Champions League" && p.season.cupApps > 0), clubs = [...new Set(field.map((p) => p.season!.team))], list = field.filter((p) => p.values.estimate != null);
  if (clubs.length < 12 || !list.length) return null;
  return { scope: { id: "overall", label: "Overall: this season's Champions League players", group: "Overall", basis: "model", players: list.length, note: `Regulars from the ${clubs.length} Champions League clubs whose squads we've read. The estimate is our own model. It uses goals (worth more against better defences), games played and how strong his club is.` }, people: list };
}
/** How far to believe the estimate for one position, from the test on leagues the model hadn't seen. */
export function estimateTrust(role: Role, basis: Basis): { word: string; match: number } | null { const all = getSeasonModel(), m = (basis === "fpl" ? all?.full : all)?.match[modelOf(role)]; return m == null ? null : { word: matchWord(m), match: m }; }

function eventPools(): Map<string, Pool> {
  const pools = new Map<string, Pool>();
  // Event data: every pass and tackle counted, with the exact position each player started in.
  const starts = new Map<string, Map<Role, number>>();
  for (const r of all<R>("SELECT p.id, f.competition_id AS comp, f.season, l.position, count(*) AS n FROM player_match m JOIN players p ON p.id = m.player_id JOIN fixtures f ON f.id = m.fixture_id JOIN lineups l ON l.fixture_id = m.fixture_id AND l.player = p.name AND l.team_id = m.team_id WHERE l.started = 1 GROUP BY 1, 2, 3, 4")) {
    const role = eventRole(r.position as string | null), k = `${r.id}~${r.comp}~${r.season}`;
    if (!role) continue;
    const m = starts.get(k) ?? new Map<Role, number>(); m.set(role, (m.get(role) ?? 0) + (r.n as number)); starts.set(k, m);
  }
  const conceded = new Map(all<R>("SELECT m.player_id AS id, f.competition_id AS comp, f.season, sum(CASE WHEN m.team_id = f.home_id THEN f.ag ELSE f.hg END) AS n, sum((SELECT count(*) FROM shots s WHERE s.fixture_id = m.fixture_id AND s.team_id <> m.team_id AND s.outcome = 'Saved')) AS saved FROM player_match m JOIN fixtures f ON f.id = m.fixture_id WHERE m.position = 'GKP' AND m.minutes >= 80 GROUP BY 1, 2, 3").map((r) => [`${r.id}~${r.comp}~${r.season}`, r]));
  const groups = new Map<string, Candidate[]>();
  for (const r of all<R>(`SELECT p.id, p.name, f.competition_id AS comp, c.name AS league, c.country, f.season, max(m.team_id) AS teamId, t.display_name AS team, t.crest_url AS crest, sum(m.minutes) AS mins, sum(goals - penalties) AS goals, sum(np_xg) AS xg, sum(assists) AS assists, sum(xa) AS xa, sum(shots) AS shots, sum(key_passes) AS keyPasses, sum(passes) AS passes, sum(passes_completed) AS done, sum(box_entries) AS boxEntries, sum(dribbles) AS dribbles, sum(tackles) AS tackles, sum(interceptions) AS interceptions, sum(pressures) AS pressures
      FROM player_match m JOIN players p ON p.id = m.player_id JOIN fixtures f ON f.id = m.fixture_id JOIN competitions c ON c.id = f.competition_id JOIN teams t ON t.id = m.team_id GROUP BY p.id, f.competition_id, f.season`)) {
    const comp = r.comp as string, cup = r.country === "International", key = `${r.id}~${comp}~${r.season}`, began = starts.get(key), mins = r.mins as number;
    if (!cup && r.season !== "2015-16") continue;
    if (!began || mins < (cup ? 270 : 1200)) continue;
    const role = [...began].sort((a, b) => b[1] - a[1])[0][0], per = (k: string) => ((r[k] as number) / mins) * 90, g = conceded.get(key), faced = g ? (g.n as number) + (g.saved as number) : 0;
    const values: Candidate["values"] = { goals: per("goals"), goalsAssists: per("goals") + per("assists"), xg: per("xg"), assists: per("assists"), xa: per("xa"), shots: per("shots"), keyPasses: per("keyPasses"), boxEntries: per("boxEntries"), dribbles: per("dribbles"), tackles: per("tackles"), interceptions: per("interceptions"), pressures: per("pressures"), passing: r.passes ? (r.done as number) / (r.passes as number) : undefined, saveShare: role === "GK" && faced >= (cup ? 5 : 40) ? (g!.saved as number) / faced : undefined };
    const p: Candidate = { key, name: r.name as string, team: r.team as string, teamId: r.teamId as number, crest: r.crest as string | null, league: r.league as string, country: r.country as string, photo: null, credit: null, role, spots: [role], standing: null, facts: [`${Math.round(mins).toLocaleString("en-GB")} minutes`], compare: key, values };
    for (const id of cup ? [`${comp}|${r.season}`] : ["2015-16", `${comp}|2015-16`]) { const l = groups.get(id); if (l) l.push({ ...p }); else groups.set(id, [{ ...p }]); }
  }
  const names = new Map(all<{ id: string; name: string; country: string }>("SELECT id, name, country FROM competitions").map((c) => [c.id, c]));
  const FULL = ["ENG1", "ESP1", "ITA1", "FRA1"];
  for (const [id, l] of [...groups].sort(([a], [b]) => Number(b.startsWith("SB-WC")) - Number(a.startsWith("SB-WC")) || Number(b.startsWith("SB-")) - Number(a.startsWith("SB-")) || Number(b === "2015-16") - Number(a === "2015-16") || a.localeCompare(b))) {
    const [comp, season] = id.split("|"), c = names.get(comp), cup = comp.startsWith("SB-");
    if (l.length < 60 || (!cup && id !== "2015-16" && !FULL.includes(comp))) continue;
    pools.set(id, { scope: { id, label: id === "2015-16" ? "2015-16: England, Spain, Italy and France" : cup ? `${c?.name} ${season}` : `${c?.name} 2015-16`, group: "Counted on the pitch", basis: "events", note: cup ? "Every pass, tackle and shot of the tournament, counted the same way for every country. Players need 270 minutes, so a hot week or two can carry someone a long way." : "Every pass, tackle and shot of the season, counted the same way. Players need 1,200 minutes. It's the last season with full open data for these leagues.", players: l.length }, people: l });
  }
  return pools;
}

/** Detailed positions for Premier League regulars this season, keyed by player id. */
export function premierRoles(): Map<number, { role: Role; name: string; estimate: number | null }> {
  return new Map((load()?.pools.get("fpl")?.people ?? []).map((p) => [+p.key.slice(4), { role: p.role, name: p.name, estimate: p.values.estimate ?? null }]));
}

/** Before the estimate has been trained, lists holding the Premier League use its count for positions goals say nothing about. */
const borrows = ({ scope, people }: Pool, s: Spot) => scope.basis === "record" && ["europe", "now|ENG1"].includes(scope.id) && !["AM", "LW", "RW", "ST", "FWD"].includes(s) && !people.some((p) => p.values.estimate != null);

/** Where everyone stands on the main figure of his position, list by list: first among all midfielders (or defenders, or forwards), then in his exact spot. */
export function listPlaces(): { key: string; scope: string; label: string; spot: Spot; rank: number; of: number; by: StatId; value: number }[] {
  return [...(load()?.pools.values() ?? [])].map(withScores).flatMap((pool) => (["DEF", "MID", "FWD", ...ROLES.map(([r]) => r)] as Spot[]).flatMap((spot) => {
    const by = borrows(pool, spot) ? undefined : MEASURES[pool.scope.basis][spot]?.find((m) => pool.people.some((p) => p.values[m] != null)), rows = by ? orderBy(pool.people.filter((p) => lineOf(p.role) === spot || p.spots.some((x) => x === spot)), by) : [];
    return rows.map((r, i) => ({ key: r.key, scope: pool.scope.id, label: pool.scope.label, spot, rank: i + 1, of: rows.length, by: by!, value: r.value }));
  }));
}

export function bestPlayers(f: { scope?: string; spot?: string; by?: string; find?: string }, limit = 25): BestList | null {
  const d = load();
  if (!d?.pools.size) return null;
  const pool = withScores(d.pools.get(f.scope ?? "") ?? d.pools.get("overall") ?? d.pools.get("fpl") ?? [...d.pools.values()][0]), spot = SPOTS.find((s) => s.id === f.spot)?.id ?? "FWD";
  // Lists that include the Premier League can fall back on its count for positions nobody counts elsewhere. Other leagues can't.
  const spare = pool.scope.basis === "record" && ["europe", "now|ENG1"].includes(pool.scope.id) ? d.pools.get("fpl") : undefined, sourceOf = (s: Spot) => (spare && borrows(pool, s) ? spare : pool);
  const isRole = (s: Spot): s is Role => ROLES.some(([x]) => x === s), fits = (s: Spot) => sourceOf(s).people.filter((p) => (isRole(s) ? p.spots.includes(s) : lineOf(p.role) === s));
  const figuresFor = (s: Spot) => MEASURES[sourceOf(s).scope.basis][s] ?? [], mine = fits(spot), measures = figuresFor(spot).filter((m) => mine.some((p) => p.values[m] != null)), by = measures.find((m) => m === f.by) ?? measures[0] ?? null, rows = by ? orderBy(mine, by) : [];
  // One name per position on the pitch, so someone who plays both sides doesn't take two places.
  const leaders: BestList["leaders"] = {}, used = new Set<string>();
  for (const [r] of ROLES) { const m = r === spot && by ? by : figuresFor(r).find((x) => fits(r).some((p) => p.values[x] != null)), top = m && orderBy(fits(r), m).find((x) => !used.has(x.key)); if (top) { leaders[r] = top; used.add(top.key); } }
  return { scopes: [...d.pools.values()].map((p) => p.scope), scope: pool.scope, spot, rows: rows.slice(0, limit), pool: rows.length, by, measures, leaders, missing: d.missing, borrowed: ROLES.map(([r]) => r).filter((r) => sourceOf(r) !== pool), from: sourceOf(spot).scope, found: rows.flatMap((row, i) => (f.find && row.key === f.find ? [{ place: i + 1, row }] : []))[0] ?? null };
}
