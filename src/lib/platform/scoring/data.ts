// Player pools for each competition, scored and filterable, plus everything a player's report needs.
import type { Db } from "../db.ts";
import { getDb } from "../db.ts";
import { premierRoles } from "../best.ts";
import { all, one, untilNextImport } from "../queries.ts";
import type { Role } from "../squadRoles.ts";
import { learnSteady, scorePool, trustWord, type Person, type Scored, type Steady } from "./engine.ts";
import { FIELDS, type Field } from "./events.ts";
import { ADJUSTED, BOARDS, DEFAULT_WEIGHTS, MODELS, REPEATS, modelOf, show, STAT, type Model, type Totals, type Weights } from "./metrics.ts";

type R = Record<string, string | number | null>;
export interface Club { id: number; name: string; crest: string | null }
export interface Entry {
  /** Player, competition and season; the same key the comparison page uses. */
  key: string; id: number; name: string; person: string | null; nation: string | null; born: string | null; age: number | null; photo: string | null;
  comp: string; season: string; league: string; clubs: Club[]; role: Role; model: Model; primary: boolean; games: number; starts: number; minutes: number; ball: number | null; totals: Totals; scored: Scored;
  /** Where his club stood on points per game, 0 best to 1 worst. */
  clubPlace: number | null; source: string;
  /** The competitions added together, in the list that covers all of them. */
  from?: string[];
  /** This season's estimate, where no full score is possible. */
  estimate?: number | null;
}
export interface PoolInfo { id: string; label: string; kind: "overall" | "tournament" | "league" | "now"; minMinutes: number; note: string; source: string }

const FULL = ["ENG1", "ESP1", "ITA1", "FRA1"], ALL_2015 = "2015-16";
/** Every fully counted competition added together. Kept out of getPools, because it repeats what the others hold. */
export const EVERY: PoolInfo = { id: "all", label: "Overall: every competition together", kind: "overall", minMinutes: 900, source: "statsbomb", note: "Everything counted in full by StatsBomb, added up for each player: 2015-16 in four big leagues, and the big national-team tournaments from 2018 to 2024. This season isn't in it, because nobody gives away full counts for it." };
const COUNTED = "Every pass, tackle and shot, counted by StatsBomb.";
export function getPools(): PoolInfo[] {
  return untilNextImport("score pools", () => {
    const got = all<R>("SELECT f.competition_id AS comp, f.season, c.name, c.country, count(DISTINCT e.fixture_id) AS n FROM player_event e JOIN fixtures f ON f.id = e.fixture_id JOIN competitions c ON c.id = f.competition_id GROUP BY 1, 2");
    const cups = got.filter((r) => r.country === "International" && (r.n as number) >= 25).sort((a, b) => String(b.season).localeCompare(String(a.season)) || (b.n as number) - (a.n as number)).map((r): PoolInfo => ({ id: `${r.comp}|${r.season}`, label: `${r.name} ${r.season}`, kind: "tournament", minMinutes: 180, source: "statsbomb", note: `${COUNTED} ${r.n} matches. Nobody plays more than seven or so, so treat close scores as level.` }));
    const leagues = got.filter((r) => r.season === ALL_2015 && FULL.includes(r.comp as string) && (r.n as number) >= 290).sort((a, b) => FULL.indexOf(a.comp as string) - FULL.indexOf(b.comp as string));
    const old = leagues.map((r): PoolInfo => ({ id: `${r.comp}|${r.season}`, label: `${r.name} ${r.season}`, kind: "league", minMinutes: 900, source: "statsbomb", note: `${COUNTED} ${r.n} matches. The most recent season StatsBomb gives away in full for this league.` }));
    if (leagues.length > 1) old.unshift({ id: ALL_2015, label: `${leagues.length} big leagues together 2015-16`, kind: "league", minMinutes: 900, source: "statsbomb", note: `${COUNTED} Leagues differ in standard, and these scores aren't adjusted for it.` });
    const now: PoolInfo[] = one("SELECT 1 FROM player_stats LIMIT 1") ? [{ id: "fpl", label: "Premier League this season", kind: "now", minMinutes: 450, source: "fpl", note: "The only free count for this season. It has no passes, duels, dribbles or mistakes, so no position reaches a score. Each figure is still ranked." }] : [];
    const totals = all<R>("SELECT x.competition_id AS comp, x.season, c.name, count(*) AS n FROM player_season x JOIN competitions c ON c.id = x.competition_id GROUP BY 1, 2 HAVING n >= 200").map((r): PoolInfo => ({ id: `api|${r.comp}|${r.season}`, label: `${r.name} ${r.season} season totals`, kind: "league", minMinutes: 900, source: "api-football", note: "Season totals from API-Football. No expected goals, progressive passes or mistakes." }));
    return [...cups, ...now, ...old, ...totals];
  });
}

export function getModel(): { id: number | null; at: string | null; note: string; weights: Weights } {
  const r = one<{ id: number; created_at: string; note: string; weights: string }>("SELECT id, created_at, note, weights FROM score_models WHERE active = 1 ORDER BY id DESC LIMIT 1");
  return r ? { id: r.id, at: r.created_at, note: r.note, weights: JSON.parse(r.weights) as Weights } : { id: null, at: null, note: "Starting weights", weights: DEFAULT_WEIGHTS };
}

export const getVersions = () => all<{ id: number; at: string; note: string; active: number; scores: number }>("SELECT m.id, m.created_at AS at, m.note, m.active, (SELECT count(*) FROM player_scores s WHERE s.model_id = m.id) AS scores FROM score_models m ORDER BY m.id DESC");

const SUMS = `${FIELDS.map((f) => `sum(e.${f}) AS ${f}`).join(", ")}, ${ADJUSTED.map((f) => `sum(e.${f} * 0.5 / max(0.2, 1 - e.own_share)) AS adj_${f}`).join(", ")}, sum(e.minutes) AS minutes`;
const totalsOf = (r: R): Totals => ({ minutes: r.minutes as number, counts: Object.fromEntries(FIELDS.map((f) => [f, r[f] as number])), adj: Object.fromEntries(ADJUSTED.map((f) => [f, r[`adj_${f}`] as number])) });
function add(a: Totals, b: Totals): Totals {
  const sum = (x: Partial<Record<string, number>>, y: Partial<Record<string, number>>) => Object.fromEntries(Object.keys(x).map((k) => [k, x[k]! + (y[k] ?? 0)]));
  return { minutes: a.minutes + b.minutes, counts: sum(a.counts, b.counts), adj: sum(a.adj, b.adj) };
}
/** Shots on target go in more often than the chance alone suggests. This scales expected goals so that a competition's total matches the goals really scored. */
function calibrate(list: Totals[]): void {
  const x = list.reduce((s, t) => s + (t.counts.xg_faced ?? 0), 0), g = list.reduce((s, t) => s + (t.counts.np_conceded ?? 0), 0);
  if (x > 0) for (const t of list) t.counts.xg_faced = (t.counts.xg_faced ?? 0) * (g / x);
}

/** How many minutes each figure needs before it means something, learnt by comparing two halves of the 2015-16 season. */
export const getSteady = (): Steady => untilNextImport("steady", () => {
  const seen = new Map<string, { role: Role; a?: Totals; b?: Totals }>();
  for (const r of all<R>(`SELECT e.player_id AS id, e.role, e.fixture_id % 2 AS half, ${SUMS} FROM player_event e JOIN fixtures f ON f.id = e.fixture_id WHERE f.season = '2015-16' AND e.role IS NOT NULL GROUP BY 1, 2, 3`)) {
    const m = modelOf(r.role as Role), k = `${r.id}|${m}`, x = seen.get(k) ?? { role: r.role as Role }, side = r.half ? "a" : "b", t = totalsOf(r);
    x[side] = x[side] ? add(x[side]!, t) : t; seen.set(k, x);
  }
  return learnSteady([...seen.values()].flatMap((x) => (x.a && x.b && x.a.minutes >= 600 && x.b.minutes >= 600 ? [{ role: x.role, a: x.a, b: x.b }] : [])));
});

const ageAt = (born: string | null, on: string | null) => { if (!born || !on) return null; const a = new Date(born), b = new Date(on); return b.getUTCFullYear() - a.getUTCFullYear() - (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate()) ? 1 : 0); };

export interface Cut { from?: string; to?: string; minMinutes?: number }
const kept = new Map<string, { stamp: string; list: Entry[] }>();
export function forgetPools(): void { kept.clear(); }

/** Everyone in a pool, scored against others who play the same position there. */
export function getEntries(poolId: string, cut: Cut = {}): Entry[] {
  const info = poolId === EVERY.id ? EVERY : getPools().find((p) => p.id === poolId);
  if (!info || !getDb()) return [];
  const model = getModel(), least = Math.max(1, cut.minMinutes ?? info.minMinutes), k = [poolId, cut.from ?? "", cut.to ?? "", least].join("~");
  const stamp = String(one<{ v: string }>("SELECT COALESCE((SELECT max(finished_at) FROM sync_runs), '') || COALESCE((SELECT max(updated_at) FROM people), '') AS v")?.v) + model.id;
  const had = kept.get(k);
  if (had?.stamp === stamp) return had.list;
  const list = info === EVERY ? together(cut, least) : info.source === "statsbomb" ? fromEvents(poolId, cut, least) : info.source === "fpl" ? fromPremier(least) : fromTotals(poolId, least);
  const scored = scorePool(list.map((e): Person & { e: Entry } => ({ id: e.id, role: e.role, totals: e.totals, e })), model.weights, getSteady());
  for (const [p, s] of scored) (p as Person & { e: Entry }).e.scored = s;
  if (kept.size > 24) kept.delete(kept.keys().next().value!);
  kept.set(k, { stamp, list });
  return list;
}

/** Photos come from the squad lists, for players whose record has been joined to one. */
const photos = () => untilNextImport("squad photos", () => new Map(all<{ k: string; photo: string }>("SELECT 'wiki:' || page AS k, photo FROM squad_players WHERE photo IS NOT NULL AND page IS NOT NULL").map((r) => [r.k, r.photo])));
/** StatsBomb writes some countries the long way round. */
const TIDY: Record<string, string> = { "Congo, (Kinshasa)": "DR Congo", "Congo (Brazzaville)": "Congo", "Czech Republic": "Czechia", "Côte d'Ivoire": "Ivory Coast", "Iran, Islamic Republic of": "Iran", "Korea (South)": "South Korea", "Lao PDR": "Laos", "Macedonia, Republic of": "North Macedonia", "Tanzania, United Republic of": "Tanzania", "United States of America": "United States", "Venezuela (Bolivarian Republic)": "Venezuela" };
const nationOf = (n: unknown) => (n ? TIDY[n as string] ?? (n as string) : null);
const PEOPLE = "LEFT JOIN player_links l ON l.player_id = p.id LEFT JOIN people w ON w.key = l.person";
/** Points per game placings within a competition, 0 for the best club and 1 for the worst. */
function places(comp: string, season: string): Map<number, number> {
  const rows = all<{ id: number; ppg: number }>("SELECT t.id, avg(CASE WHEN f.hg = f.ag THEN 1.0 WHEN (f.home_id = t.id) = (f.hg > f.ag) THEN 3.0 ELSE 0 END) AS ppg FROM fixtures f JOIN teams t ON t.id IN (f.home_id, f.away_id) WHERE f.competition_id = ? AND f.season = ? AND f.hg IS NOT NULL GROUP BY 1 ORDER BY 2 DESC", comp, season);
  return new Map(rows.map((r, i) => [r.id, rows.length > 1 ? i / (rows.length - 1) : 0]));
}

function fromEvents(poolId: string, cut: Cut, least: number): Entry[] {
  const [comp, season] = poolId === ALL_2015 ? [null, ALL_2015] : poolId.split("|");
  const where = `f.season = ? AND ${comp ? "f.competition_id = ?" : `f.competition_id IN (${FULL.map((c) => `'${c}'`).join(",")})`} AND f.date >= ? AND f.date <= ?`, args = [season, ...(comp ? [comp] : []), cut.from ?? "0", cut.to ?? "9"];
  const clubs = new Map<string, Club[]>();
  for (const r of all<R>(`SELECT e.player_id AS id, f.competition_id AS comp, t.id AS team, t.display_name AS name, t.crest_url AS crest FROM player_event e JOIN fixtures f ON f.id = e.fixture_id JOIN teams t ON t.id = e.team_id WHERE ${where} GROUP BY 1, 2, 3 ORDER BY max(f.date) DESC`, ...args)) { const k = `${r.id}~${r.comp}`; clubs.set(k, [...(clubs.get(k) ?? []), { id: r.team as number, name: r.name as string, crest: r.crest as string | null }]); }
  const groups = new Map<string, { row: R; roles: [Role, number][]; games: number; starts: number; ball: number; totals: Totals }>();
  for (const r of all<R>(`SELECT p.id, p.name, COALESCE(p.nation, w.nation) AS nation, w.born, l.person, x.* FROM (SELECT e.player_id, e.role, f.competition_id AS comp, max(f.date) AS last, count(*) AS games, sum(e.started) AS starts, sum(e.own_share * e.minutes) AS ball, ${SUMS} FROM player_event e JOIN fixtures f ON f.id = e.fixture_id WHERE ${where} AND e.role IS NOT NULL GROUP BY 1, 2, 3) x JOIN players p ON p.id = x.player_id ${PEOPLE}`, ...args)) {
    const role = r.role as Role, k = `${r.id}~${r.comp}~${modelOf(role)}`, t = totalsOf(r), g = groups.get(k), games = r.games as number, starts = r.starts as number, ball = r.ball as number;
    if (!g) groups.set(k, { row: r, roles: [[role, t.minutes]], games, starts, ball, totals: t });
    else { g.roles.push([role, t.minutes]); g.totals = add(g.totals, t); g.games += games; g.starts += starts; g.ball += ball; }
  }
  const main = new Map<string, number>();
  for (const [k, g] of groups) { const who = k.slice(0, k.lastIndexOf("~")); main.set(who, Math.max(main.get(who) ?? 0, g.totals.minutes)); }
  const names = new Map(all<R>("SELECT id, name FROM competitions").map((c) => [c.id as string, c.name as string])), place = new Map([...new Set([...groups.values()].map((g) => g.row.comp as string))].map((c) => [c, places(c, season)]));
  const list = [...groups].flatMap(([k, g]): Entry[] => {
    if (g.totals.minutes < least) return [];
    const r = g.row, c = r.comp as string, role = [...g.roles].sort((a, b) => b[1] - a[1])[0][0], mine = clubs.get(`${r.id}~${c}`) ?? [];
    return [{ key: `${r.id}~${c}~${season}`, id: r.id as number, name: r.name as string, person: r.person as string | null, nation: nationOf(r.nation), born: r.born as string | null, age: ageAt(r.born as string | null, r.last as string), photo: photos().get(r.person as string) ?? null, comp: c, season, league: names.get(c) ?? c, clubs: mine, role, model: modelOf(role), primary: g.totals.minutes === main.get(k.slice(0, k.lastIndexOf("~"))), games: g.games, starts: g.starts, minutes: g.totals.minutes, ball: g.ball / g.totals.minutes, totals: g.totals, clubPlace: mine[0] ? place.get(c)?.get(mine[0].id) ?? null : null, source: "statsbomb", scored: null as unknown as Scored }];
  });
  for (const c of new Set(list.map((e) => e.comp))) calibrate(list.filter((e) => e.comp === c && e.model === "GK").map((e) => e.totals));
  return list;
}

/** Adds up each player's competitions. His details come from the latest one, his report link from the one he played most in. */
function together(cut: Cut, least: number): Entry[] {
  const seen = new Map<string, { parts: Entry[]; labels: string[] }>();
  for (const p of getPools()) if (p.source === "statsbomb" && p.id !== ALL_2015) for (const e of fromEvents(p.id, cut, 1)) { const k = `${e.id}~${e.model}`, x = seen.get(k) ?? { parts: [], labels: [] }; x.parts.push(e); x.labels.push(p.label); seen.set(k, x); }
  const most = new Map<number, number>(), list = [...seen.values()].flatMap(({ parts, labels }): Entry[] => {
    const totals = parts.map((e) => e.totals).reduce(add), id = parts[0].id;
    most.set(id, Math.max(most.get(id) ?? 0, totals.minutes));
    if (totals.minutes < least) return [];
    const main = [...parts].sort((a, b) => b.minutes - a.minutes)[0], last = [...parts].sort((a, b) => endOf(b.season).localeCompare(endOf(a.season)))[0];
    return [{ ...main, name: last.name, age: last.age, clubs: [...new Map(parts.flatMap((e) => e.clubs).map((c) => [c.id, c])).values()], games: parts.reduce((s, e) => s + e.games, 0), starts: parts.reduce((s, e) => s + e.starts, 0), minutes: totals.minutes, ball: parts.reduce((s, e) => s + (e.ball ?? 0.5) * e.minutes, 0) / totals.minutes, totals, clubPlace: null, from: labels, scored: null as unknown as Scored }];
  });
  for (const e of list) e.primary = e.minutes === most.get(e.id);
  return list;
}

function fromPremier(least: number): Entry[] {
  const roles = premierRoles(), season = one<{ s: string }>("SELECT max(season) AS s FROM player_stats")!.s, place = places("ENG1", season), today = new Date().toISOString().slice(0, 10);
  return all<R>(`SELECT p.id, p.name, p.photo_url AS photo, w.nation, w.born, l.person, t.id AS team, t.display_name AS club, t.crest_url AS crest, s.* FROM player_stats s JOIN players p ON p.id = s.player_id JOIN teams t ON t.id = p.team_id ${PEOPLE} WHERE p.source = 'fpl' AND s.season = ? AND s.minutes >= ?`, season, least).flatMap((r): Entry[] => {
    const who = roles.get(r.id as number);
    if (!who) return [];
    const c: Totals["counts"] = {}, set = (k: keyof Totals["counts"], col: string) => { if (r[col] != null) c[k] = r[col] as number; };
    set("goals", "goals"); set("assists", "assists"); set("all_xg", "xg"); set("xa", "xa"); set("tackles", "tackles"); set("def_actions", "cbi"); set("recoveries", "recoveries");
    if (who.role === "GK") { set("saves", "saves"); set("conceded", "conceded"); set("team_xg_against", "xgc"); set("clean_sheets", "clean_sheets"); }
    return [{ key: `${r.id}~ENG1~${season}`, id: r.id as number, name: who.name, person: r.person as string | null, nation: r.nation as string | null, born: r.born as string | null, age: ageAt(r.born as string | null, today), photo: r.photo as string | null, comp: "ENG1", season, league: "Premier League", clubs: [{ id: r.team as number, name: r.club as string, crest: r.crest as string | null }], role: who.role, model: modelOf(who.role), primary: true, games: r.starts as number, starts: r.starts as number, minutes: r.minutes as number, ball: null, totals: { minutes: r.minutes as number, counts: c, adj: {} }, clubPlace: place.get(r.team as number) ?? null, source: "fpl", estimate: who.estimate, scored: null as unknown as Scored }];
  });
}

/** Providers that publish season totals. Their positions are broad, so only positions that need no guess are used. */
function fromTotals(poolId: string, least: number): Entry[] {
  const [, comp, season] = poolId.split("|"), place = places(comp, season), names: Record<string, Role> = { GKP: "GK" };
  return all<R>(`SELECT p.id, p.name, p.photo_url AS photo, COALESCE(p.nation, w.nation) AS nation, COALESCE(p.born, w.born) AS born, l.person, t.id AS team, t.display_name AS club, t.crest_url AS crest, c.name AS league, x.position AS line, x.minutes, x.starts, x.stats, q.roles, q.position AS qline FROM player_season x JOIN players p ON p.id = x.player_id JOIN competitions c ON c.id = x.competition_id LEFT JOIN teams t ON t.id = x.team_id ${PEOPLE} LEFT JOIN squad_players q ON q.page = substr(l.person, 6) AND l.person LIKE 'wiki:%' WHERE x.competition_id = ? AND x.season = ? AND x.minutes >= ? GROUP BY p.id`, comp, season, least).flatMap((r): Entry[] => {
    const role = names[r.line as string] ?? (r.roles ? wikiRole(r.roles as string) : null);
    if (!role) return [];
    return [{ key: `${r.id}~${comp}~${season}`, id: r.id as number, name: r.name as string, person: r.person as string | null, nation: r.nation as string | null, born: r.born as string | null, age: ageAt(r.born as string | null, `${season.slice(0, 4)}-12-31`), photo: r.photo as string | null, comp, season, league: r.league as string, clubs: r.team ? [{ id: r.team as number, name: r.club as string, crest: r.crest as string | null }] : [], role, model: modelOf(role), primary: true, games: r.starts as number, starts: r.starts as number, minutes: r.minutes as number, ball: null, totals: { minutes: r.minutes as number, counts: JSON.parse(r.stats as string), adj: {} }, clubPlace: r.team ? place.get(r.team as number) ?? null : null, source: "api-football", scored: null as unknown as Scored }];
  });
}
const wikiRole = (s: string): Role | null => { const first = s.split(",")[0]; return /goalkeeper/i.test(first) ? "GK" : /cent(re|er)[- ]?back/i.test(first) ? "CB" : /left[- ](wing-?)?back/i.test(first) ? "LB" : /right[- ](wing-?)?back/i.test(first) ? "RB" : /defensive mid/i.test(first) ? "DM" : /attacking mid/i.test(first) ? "AM" : /winger/i.test(first) ? "RW" : /midfield/i.test(first) ? "CM" : /striker|forward/i.test(first) ? "ST" : null; };

export interface Search extends Cut { pool?: string; board?: string; model?: string; role?: string; club?: string; nation?: string; minAge?: number; maxAge?: number; by?: string; second?: boolean }
export interface RankRow { e: Entry; value: number; text: string; note?: string }
export interface Ranking { pools: PoolInfo[]; pool: PoolInfo; board: string; model: Model; by: string; rows: RankRow[]; total: number; ages: { known: number; of: number }; clubs: Club[]; nations: string[]; stats: string[]; dates: [string, string] | null; leastMinutes: number }
export const EXTRA_BOARDS = [
  { id: "score", name: "Best by position", help: "The position score out of 100." },
  { id: "young", name: "Best young players", help: "Aged 21 or under when the competition ended, by position score." },
  { id: "improved", name: "Most improved", help: "The biggest rise in position score since the last competition, up to four years earlier, that we have for the same player in the same position. Each score is against that competition's players, so weaker opposition can lift it too. Goalkeepers are left out because their scores swing too much." },
  { id: "underrated", name: "Underrated", help: "Scored in the top quarter of his position while his team finished in the bottom half on points. No free source records reputation, so the team's standing takes its place." },
];

export function rank(q: Search, limit = 50): Ranking | null {
  const pools = [EVERY, ...getPools()], pool = pools.find((p) => p.id === q.pool) ?? EVERY;
  if (pools.length < 2) return null;
  const least = q.minMinutes ?? pool.minMinutes, everyone = getEntries(pool.id, { from: q.from, to: q.to, minMinutes: least }), board = EXTRA_BOARDS.find((b) => b.id === q.board)?.id ?? BOARDS.find((b) => b.id === q.board)?.id ?? "score";
  const model = MODELS.find((m) => m.id === q.model)?.id ?? "ST", role = MODELS.find((m) => m.id === model)!.roles.find((r) => r === q.role), group = everyone.filter((e) => e.model === model), cross = BOARDS.find((b) => b.id === board);
  const stats = [...new Set(group.flatMap((e) => Object.keys(e.scored.marks)))].sort((a, b) => [...STAT.keys()].indexOf(a) - [...STAT.keys()].indexOf(b)), hasScore = group.some((e) => e.scored.score != null);
  const by = board === "score" ? (stats.includes(q.by ?? "") ? q.by! : hasScore ? "score" : group.some((e) => e.estimate != null) ? "estimate" : stats[0] ?? "score") : board;
  const allModels = q.model === "any" || (!!cross && !q.model) || (["young", "improved", "underrated"].includes(board) && !q.model), base = allModels ? everyone : group;
  const fits = base.filter((e) => (q.second || e.primary) && (allModels || !role || e.role === role) && (!q.club || e.clubs.some((c) => String(c.id) === q.club)) && (!q.nation || e.nation === q.nation) && (q.minAge == null || (e.age != null && e.age >= q.minAge)) && (q.maxAge == null || (e.age != null && e.age <= q.maxAge)));
  const scoreText = (v: number) => v.toFixed(0);
  // A change in a score that never repeats is only noise, so goalkeepers stay out of these two lists.
  const steadyJob = (e: Entry) => (REPEATS[e.model] ?? 1) >= 0.3;
  let rows: RankRow[] = [];
  if (cross) rows = fits.filter((e) => cross.models.includes(e.model)).flatMap((e) => { const p = cross.stats.map((id) => e.scored.marks[id]?.pct); return p.some((x) => x == null) ? [] : [{ e, value: p.reduce((a, b) => a! + b!, 0)! / p.length, text: scoreText(p.reduce((a, b) => a! + b!, 0)! / p.length), note: cross.stats.map((id) => `${STAT.get(id)!.name} ${show(STAT.get(id)!, e.scored.marks[id].value)}`).join(", ") }]; });
  else if (board === "improved") rows = fits.filter(steadyJob).flatMap((e) => { const b = before(e); return b && e.scored.score != null && b.scored.score != null && e.scored.score > b.scored.score ? [{ e, value: e.scored.score - b.scored.score, text: `+${(e.scored.score - b.scored.score).toFixed(0)}`, note: `${b.scored.score.toFixed(0)} in ${b.league} ${b.season}, ${e.scored.score.toFixed(0)} here` }] : []; });
  else {
    const by2 = STAT.get(by);
    rows = fits.filter((e) => (board !== "young" || (e.age != null && e.age <= 21)) && (board !== "underrated" || (steadyJob(e) && (e.scored.percentile ?? 0) >= 75 && (e.clubPlace ?? 0) >= 0.5))).flatMap((e) => {
      if (board === "score" && by2) { const m = e.scored.marks[by]; return m ? [{ e, value: m.value, text: show(by2, m.value) }] : []; }
      if (by === "estimate") return e.estimate == null ? [] : [{ e, value: e.estimate, text: scoreText(e.estimate) }];
      return e.scored.score == null ? [] : [{ e, value: e.scored.score, text: scoreText(e.scored.score) }];
    });
  }
  const low = board === "score" && STAT.get(by)?.low;
  rows.sort((a, b) => (low ? a.value - b.value : b.value - a.value) || b.e.minutes - a.e.minutes);
  const clubs = [...new Map(everyone.flatMap((e) => e.clubs).map((c) => [c.id, c])).values()].sort((a, b) => a.name.localeCompare(b.name)), nations = [...new Set(everyone.flatMap((e) => (e.nation ? [e.nation] : [])))].sort();
  const [comp, season] = pool.id.split("|"), d = pool.source === "statsbomb" && pool !== EVERY ? one<{ a: string; b: string }>(`SELECT min(f.date) AS a, max(f.date) AS b FROM fixtures f WHERE f.season = ? AND f.hg IS NOT NULL AND f.competition_id = ?`, season ?? ALL_2015, season ? comp : "ENG1") : undefined;
  return { pools, pool, board, model, by, rows: rows.slice(0, limit).map((r) => (r.e.from && !r.note ? { ...r, note: r.e.from.join(", ") } : r)), total: rows.length, ages: { known: base.filter((e) => e.age != null).length, of: base.length }, clubs, nations, stats, dates: d?.a ? [d.a, d.b] : null, leastMinutes: least };
}

const endOf = (s: string) => (s.includes("-") ? `20${s.slice(-2)}` : s);
/** The same man in the same position in the competition before this one. */
function before(e: Entry): Entry | null {
  const older = getPools().filter((p) => p.source === "statsbomb" && p.id !== ALL_2015 && endOf(p.id.split("|")[1]) < endOf(e.season) && +endOf(e.season) - +endOf(p.id.split("|")[1]) <= 4).sort((a, b) => endOf(b.id.split("|")[1]).localeCompare(endOf(a.id.split("|")[1])));
  for (const p of older) { const hit = getEntries(p.id).find((x) => x.id === e.id && x.model === e.model); if (hit) return hit; }
  return null;
}

export const poolOf = (comp: string, season: string): string | null => getPools().find((p) => p.id === `${comp}|${season}` || p.id === `api|${comp}|${season}` || (p.id === "fpl" && comp === "ENG1" && season === one<{ s: string }>("SELECT max(season) AS s FROM player_stats")?.s))?.id ?? null;
/** One entry by key, in the position he played most unless another is asked for. */
export function findEntry(key: string, model?: string): Entry | null {
  const [id, comp, season] = key.split("~"), pool = comp && season ? poolOf(comp, season) : null;
  if (!pool) return null;
  const mine = getEntries(pool).filter((e) => String(e.id) === id);
  return mine.find((e) => e.model === model) ?? mine.find((e) => e.primary) ?? mine[0] ?? null;
}

/** The one figure that says most about each job, used to follow a player from match to match. */
const HEADLINE: Record<Model, string> = { GK: "prevented", CB: "interceptions", FB: "sca", DM: "recoveries", CM: "progPasses", AM: "sca", W: "sca", ST: "npxg" };
export interface MatchLine { fixture: number; date: string; opponent: string; home: boolean; gf: number; ga: number; minutes: number; role: Role | null; value: number | null }
export interface Slice { label: string; games: number; minutes: number; values: { id: string; value: number | null }[] }
export interface Report {
  e: Entry; pool: PoolInfo; others: Entry[]; near: Entry[]; history: Entry[]; matches: MatchLine[]; headline: string; typical: number | null; beat: [number, number] | null;
  halves: Slice[]; byClub: Slice[]; byRole: Slice[]; team: { possession: number; tilt: number } | null; link: string | null; importedAt: string | null; peers: number; text: string[]; strengths: string[]; weaknesses: string[];
}
export function getReportCard(key: string, model?: string): Report | null {
  const e = findEntry(key, model);
  if (!e) return null;
  const pool = getPools().find((p) => p.id === poolOf(e.comp, e.season))!, field = getEntries(pool.id), same = field.filter((x) => x.model === e.model), ranked = same.filter((x) => x.scored.rank != null).sort((a, b) => a.scored.rank! - b.scored.rank!);
  const at = ranked.indexOf(e), near = at < 0 ? [] : ranked.slice(Math.max(0, at - 2), Math.max(0, at - 2) + 5), headline = HEADLINE[e.model], stat = STAT.get(headline)!;
  const vals = same.flatMap((x) => (x.scored.marks[headline] ? [x.scored.marks[headline].value] : [])), typical = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const rows = e.source !== "statsbomb" ? [] : all<R>(`SELECT f.id AS fixture, f.date, f.home_id AS h, f.hg, f.ag, e.team_id AS team, t.display_name AS club, o.display_name AS opp, e.role, e.minutes AS mins, e.imported_at AS at, ${FIELDS.map((f) => `e.${f}`).join(", ")}, ${ADJUSTED.map((f) => `e.${f} * 0.5 / max(0.2, 1 - e.own_share) AS adj_${f}`).join(", ")}, e.minutes FROM player_event e JOIN fixtures f ON f.id = e.fixture_id JOIN teams t ON t.id = e.team_id JOIN teams o ON o.id = CASE WHEN f.home_id = e.team_id THEN f.away_id ELSE f.home_id END WHERE e.player_id = ? AND f.competition_id = ? AND f.season = ? ORDER BY f.date`, e.id, e.comp, e.season);
  const own = rows.map((r) => ({ r, t: totalsOf(r) })), slice = (label: string, l: typeof own): Slice => { const t = l.map((x) => x.t).reduce(add); return { label, games: l.length, minutes: t.minutes, values: SLICE[e.model].map((id) => ({ id, value: STAT.get(id)!.from(t) })) }; };
  const by = (f: (r: R) => string | null) => { const m = new Map<string, typeof own>(); for (const x of own) { const k = f(x.r); if (k) m.set(k, [...(m.get(k) ?? []), x]); } return [...m].map(([k, l]) => slice(k, l)).filter((s) => s.minutes >= 90); };
  const mid = Math.floor(own.length / 2), byClub = by((r) => r.club as string), byRole = by((r) => (r.role as string | null)), long = own.filter((x) => x.t.minutes >= 60 && stat.from(x.t) != null);
  const team = e.clubs[0] && e.source === "statsbomb" ? one<{ p: number; mine: number; every: number }>("SELECT avg(CASE WHEN s.team_id = ?1 THEN s.possession END) AS p, sum(CASE WHEN s.team_id = ?1 THEN s.final_third_passes ELSE 0 END) AS mine, sum(s.final_third_passes) AS every FROM event_team_stats s JOIN fixtures f ON f.id = s.fixture_id WHERE f.competition_id = ?2 AND f.season = ?3 AND ?1 IN (f.home_id, f.away_id)", e.clubs[0].id, e.comp, e.season) : undefined;
  const ids = e.person ? all<{ id: number }>("SELECT player_id AS id FROM player_links WHERE person = ?", e.person).map((r) => r.id) : [e.id];
  const history = getPools().filter((p) => p.id !== ALL_2015).flatMap((p) => getEntries(p.id).filter((x) => ids.includes(x.id))).sort((a, b) => endOf(b.season).localeCompare(endOf(a.season)) || b.minutes - a.minutes);
  const { strengths, weaknesses, text } = explain(e, pool);
  return { e, pool, near, others: field.filter((x) => x.id === e.id && x !== e), history, headline, typical, peers: same.length, strengths, weaknesses, text,
    matches: own.map(({ r, t }) => ({ fixture: r.fixture as number, date: r.date as string, opponent: r.opp as string, home: r.h === r.team, gf: (r.h === r.team ? r.hg : r.ag) as number, ga: (r.h === r.team ? r.ag : r.hg) as number, minutes: r.mins as number, role: r.role as Role | null, value: headline === "prevented" ? null : stat.from(t) })),
    beat: typical == null || headline === "prevented" || long.length < 3 ? null : [long.filter((x) => stat.from(x.t)! > typical).length, long.length],
    halves: own.length >= 6 ? [slice("First half of his games", own.slice(0, mid)), slice("Second half", own.slice(mid))] : [], byClub: byClub.length > 1 ? byClub : [], byRole: byRole.length > 1 ? byRole : [],
    team: team?.p != null && team.every ? { possession: team.p, tilt: team.mine / team.every } : null, link: one<{ e: string }>("SELECT evidence AS e FROM player_links WHERE player_id = ?", e.id)?.e ?? null, importedAt: (rows[0]?.at as string) ?? one<{ a: string }>("SELECT updated_at AS a FROM player_stats WHERE player_id = ? LIMIT 1", e.id)?.a ?? null };
}
const SLICE: Record<Model, string[]> = { GK: ["savePct", "conceded", "passPct"], CB: ["duelPct", "interceptions", "aerialPct", "passPct"], FB: ["duelPct", "tacklesWon", "xa", "progCarries"], DM: ["interceptions", "recoveries", "duelPct", "progPasses"], CM: ["progPasses", "xa", "passPct", "recoveries"], AM: ["xa", "sca", "npGoals", "npxg"], W: ["npGoals", "npxg", "xa", "takeons"], ST: ["npGoals", "npxg", "conversion", "xa"] };

const th = (n: number) => { const r = Math.min(99, Math.max(1, Math.round(n))), t = r % 100; return `${r}${t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][r % 10] ?? "th"}`; };
const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
/** A written account made only from the recorded figures. */
export function explain(e: Entry, pool: PoolInfo): { strengths: string[]; weaknesses: string[]; text: string[] } {
  const s = e.scored, m = MODELS.find((x) => x.id === e.model)!, used = s.parts.flatMap((p) => p.stats.filter((x) => x.pct != null).map((x) => ({ id: x.id, pct: x.pct!, w: p.weight * x.share })));
  const ranked = used.length ? used : Object.entries(s.marks).map(([id, k]) => ({ id, pct: k.pct, w: 1 })), good = ranked.filter((x) => x.pct >= 75).sort((a, b) => b.pct - a.pct).slice(0, 5), bad = ranked.filter((x) => x.pct <= 30).sort((a, b) => a.pct - b.pct).slice(0, 4);
  const say = (x: { id: string; pct: number }) => `${STAT.get(x.id)!.name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} (${th(x.pct)})`, text: string[] = [];
  if (s.score != null) {
    text.push(`${e.name} scores ${s.score.toFixed(0)} out of 100 as a ${m.name.toLowerCase()}, ${s.rank === 1 ? "the best" : `number ${s.rank}`} of ${s.of} in ${pool.label.startsWith("Premier") ? "the " : ""}${pool.label} with at least ${pool.minMinutes} minutes.`);
    const parts = s.parts.filter((p) => p.score != null).map((p) => ({ p, d: (p.score! - 50) * p.weight })).sort((a, b) => b.d - a.d), up = parts.filter((x) => x.d > 0).slice(0, 2), down = parts.filter((x) => x.d < 0).reverse().slice(0, 2);
    text.push([up.length && `What lifts him most is ${list(up.map((x) => x.p.name.toLowerCase()))}`, down.length && `${up.length ? "what" : "What"} holds him back is ${list(down.map((x) => x.p.name.toLowerCase()))}`].filter(Boolean).join("; ") + ".");
  } else text.push(s.coverage < 0.7 ? `There's no score, because only ${Math.round(100 * s.coverage)}% of what the ${m.name.toLowerCase()} model needs is on record here.` : `There's no score, because fewer than 15 ${m.plural.toLowerCase()} played enough here to rank against.`);
  if (good.length) text.push(`Percentiles say how many ${m.plural.toLowerCase()} he beats out of 100. His best: ${list(good.map(say))}.`);
  if (bad.length) text.push(`His lowest: ${list(bad.map(say))}.`);
  if (e.ball != null && Math.abs(e.ball - 0.5) >= 0.05) text.push(`His team had ${Math.round(100 * e.ball)}% of the passes in his matches, so his defensive counts are scaled ${e.ball > 0.5 ? "up" : "down"} to an even share.`);
  if (s.score != null) text.push(`Trust in this score: ${trustWord(s.trust).toLowerCase()}, from ${Math.round(e.minutes).toLocaleString("en-GB")} minutes.`);
  return { strengths: good.map((x) => x.id), weaknesses: bad.map((x) => x.id), text };
}

/** Stores the scores of the current model next to those of every earlier one. */
export function saveScores(db: Db): { model: number; saved: number; pools: number } {
  let id = getModel().id;
  if (id == null) id = saveModel(db, DEFAULT_WEIGHTS, "Starting weights");
  const put = db.prepare("INSERT OR REPLACE INTO player_scores VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"), now = new Date().toISOString();
  let saved = 0, pools = 0;
  forgetPools();
  for (const p of getPools()) {
    const l = getEntries(p.id).filter((e) => e.scored.score != null);
    if (l.length) pools++;
    db.exec("BEGIN IMMEDIATE");
    try { for (const e of l) { put.run(id, p.id, e.id, e.role, e.scored.score!, e.scored.percentile!, e.scored.coverage, e.minutes, now); saved++; } db.exec("COMMIT"); } catch (err) { db.exec("ROLLBACK"); throw err; }
  }
  return { model: id, saved, pools };
}
export function saveModel(db: Db, weights: Weights, note: string): number {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("UPDATE score_models SET active = 0");
    const { id } = db.prepare("INSERT INTO score_models (created_at, note, weights, active) VALUES (?, ?, ?, 1) RETURNING id").get(new Date().toISOString(), note, JSON.stringify(weights)) as { id: number };
    db.exec("COMMIT");
    return id;
  } catch (err) { db.exec("ROLLBACK"); throw err; }
}
export type { Field };
