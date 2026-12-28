// Everything about one club against another: past matches, ratings and squads.
import { getDb } from "./db.ts";
import { renamed } from "./clubs.ts";
import { fold } from "./normalise.ts";
import { expectedGoals, resultChances, type RatingReport } from "./model/clubRatings.ts";
import { scoreMatrix } from "./model/markets.ts";
import { all, one, untilNextImport, type Triple } from "./queries.ts";
import { rolesFrom, type Line, type Role } from "./squadRoles.ts";
import { COUNTRIES } from "./sources/europe.ts";
import { ensureSquad } from "./sources/wikipedia.ts";
import { searchTeams, splitPair, type TeamHit } from "./teamSearch.ts";

export interface ResultRow { id: number; date: string; comp: string; compName: string; country: string; season: string; round: string | null; ending: string | null; home: TeamHit; away: TeamHit; hg: number; ag: number; hthg: number | null; htag: number | null }

const old = () => untilNextImport("renamed", () => renamed(getDb()!));
/** Every id a club is stored under. */
export const clubIds = (id: number): number[] => [id, ...[...old()].filter(([, now]) => now === id).map(([was]) => was)];
export const currentId = (id: number): number => old().get(id) ?? id;

const RESULT = `SELECT f.id, f.date, f.competition_id AS comp, c.name AS compName, c.country AS ccountry, f.season, f.round, f.ending, f.hg, f.ag, f.hthg, f.htag, h.id AS hid, h.display_name AS hname, h.country AS hc, h.crest_url AS hcrest, a.id AS aid, a.display_name AS aname, a.country AS ac, a.crest_url AS acrest
  FROM fixtures f JOIN competitions c ON c.id = f.competition_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id`;
type R = Record<string, string | number | null>;
const toResult = (r: R): ResultRow => ({
  id: r.id as number, date: r.date as string, comp: r.comp as string, compName: r.compName as string, country: r.ccountry as string, season: r.season as string, round: r.round as string | null, ending: r.ending as string | null, hg: r.hg as number, ag: r.ag as number, hthg: r.hthg as number | null, htag: r.htag as number | null,
  home: { id: currentId(r.hid as number), name: r.hname as string, country: r.hc as string, crest: r.hcrest as string | null }, away: { id: currentId(r.aid as number), name: r.aname as string, country: r.ac as string, crest: r.acrest as string | null },
});

export function getMeetings(a: number, b: number): ResultRow[] {
  const x = clubIds(a).join(","), y = clubIds(b).join(",");
  return all<R>(`${RESULT} WHERE f.status = 'finished' AND ((f.home_id IN (${x}) AND f.away_id IN (${y})) OR (f.home_id IN (${y}) AND f.away_id IN (${x}))) ORDER BY f.date DESC`).map(toResult);
}

/** Finished meetings with every other club, by its current id. */
export const meetingCounts = (id: number): Record<number, number> => untilNextImport("meeting counts", () => {
  const out = new Map<number, Record<number, number>>(), add = (a: number, b: number, n: number) => { const r = out.get(a) ?? {}; r[b] = (r[b] ?? 0) + n; out.set(a, r); };
  for (const r of all<{ h: number; a: number; n: number }>("SELECT home_id AS h, away_id AS a, count(*) AS n FROM fixtures WHERE status = 'finished' GROUP BY 1, 2")) { const h = currentId(r.h), a = currentId(r.a); add(h, a, r.n); add(a, h, r.n); }
  return out;
}).get(id) ?? {};

export interface ResultFilter { q?: string; country?: string; comp?: string; season?: string; date?: string; page?: number }
export interface ResultPage { rows: ResultRow[]; total: number; page: number; size: number; pair: [TeamHit, TeamHit] | null; teams: TeamHit[]; near: { before: string | null; after: string | null } | null }
const SIZE = 40;
/** Finished matches, newest first. A search can name one team, two teams, or neither. */
export function findResults(f: ResultFilter): ResultPage {
  const page = Math.max(0, Math.floor(f.page ?? 0)), where = ["f.status = 'finished'"], args: string[] = [], empty = { rows: [], total: 0, page, size: SIZE, pair: null, teams: [], near: null };
  let pair: [TeamHit, TeamHit] | null = null, teams: TeamHit[] = [];
  if (f.q?.trim()) {
    const two = splitPair(f.q);
    if (two && two[0][0] && two[1][0]) {
      pair = [two[0][0], two[1][0]];
      const x = clubIds(pair[0].id).join(","), y = clubIds(pair[1].id).join(",");
      where.push(`f.id IN (SELECT id FROM fixtures WHERE home_id IN (${x}) AND away_id IN (${y}) UNION SELECT id FROM fixtures WHERE home_id IN (${y}) AND away_id IN (${x}))`);
    } else {
      teams = two ? two[0] : searchTeams(f.q, 12);
      if (!teams.length) return empty;
      const x = teams.flatMap((t) => clubIds(t.id)).join(",");
      where.push(`f.id IN (SELECT id FROM fixtures WHERE home_id IN (${x}) UNION SELECT id FROM fixtures WHERE away_id IN (${x}))`);
    }
  }
  if (f.comp) { where.push("f.competition_id = ?"); args.push(f.comp); }
  if (f.country) { where.push("c.country = ?"); args.push(f.country); }
  if (f.season) { where.push("f.season = ?"); args.push(f.season); }
  // On an empty day, say when the closest matches either side were.
  let near: ResultPage["near"] = null;
  const FROM = "fixtures f JOIN competitions c ON c.id = f.competition_id WHERE";
  if (f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date)) {
    const side = (test: string, order: string) => one<{ d: string }>(`SELECT f.date AS d FROM ${FROM} ${where.join(" AND ")} AND f.date ${test} ? ORDER BY f.date ${order} LIMIT 1`, ...args, f.date!)?.d ?? null;
    near = { before: side("<", "DESC"), after: side(">", "ASC") };
    where.push("f.date = ?"); args.push(f.date);
  }
  const w = `WHERE ${where.join(" AND ")}`, count = () => one<{ n: number }>(`SELECT count(*) AS n FROM fixtures f JOIN competitions c ON c.id = f.competition_id ${w}`, ...args)!.n;
  return { rows: all<R>(`${RESULT} ${w} ORDER BY f.date DESC, ${f.date ? "c.country = 'Europe' DESC, c.tier, c.country, c.id, f.kickoff" : "f.kickoff DESC, c.tier"}, f.id LIMIT ${SIZE} OFFSET ${page * SIZE}`, ...args).map(toResult), total: untilNextImport(`count|${w}|${args}`, count), page, size: SIZE, pair, teams, near };
}
export const getResultFilters = () => untilNextImport("filters", () => ({
  comps: all<{ id: string; name: string; country: string }>("SELECT id, name, country FROM competitions c WHERE EXISTS (SELECT 1 FROM fixtures WHERE competition_id = c.id AND status = 'finished') ORDER BY country = 'Europe' DESC, country = 'International' DESC, tier, country").map((r) => ({ ...r })),
  seasons: all<{ s: string }>("SELECT DISTINCT season AS s FROM fixtures WHERE status = 'finished' ORDER BY s DESC").map((r) => r.s),
}));

// ---------- a match that has been played ----------

export interface PastMatch extends ResultRow {
  venue: string | null; referee: string | null;
  stats: { label: string; h: number; a: number }[]; xg: [number, number] | null; hasShots: boolean;
  model: { p: Triple; score: [number, number]; made: "before" | "test" } | null; market: Triple | null;
  lineups: { home: { player: string; shirt: number | null; position: string | null }[]; away: { player: string; shirt: number | null; position: string | null }[] } | null;
}
export function getPastMatch(id: number): PastMatch | null {
  const r = one<R>(`${RESULT} WHERE f.id = ? AND f.status = 'finished'`, id);
  if (!r) return null;
  const x = one<R>("SELECT venue, referee, home_id AS h, away_id AS a FROM fixtures WHERE id = ?", id)!, s = one<R>("SELECT * FROM match_stats WHERE fixture_id = ? LIMIT 1", id);
  const g = one<{ home: number; away: number }>("SELECT home, away FROM match_xg WHERE fixture_id = ? ORDER BY source LIMIT 1", id);
  const m = one<R>("SELECT ph, pd, pa, score_h, score_a FROM backtest_predictions WHERE fixture_id = ? ORDER BY model_version DESC LIMIT 1", id);
  const o = one<{ o1: number; ox: number; o2: number }>("SELECT o1, ox, o2 FROM odds WHERE fixture_id = ? AND market = '1x2' AND ox IS NOT NULL ORDER BY bookmaker = 'average' DESC, phase = 'closing' DESC LIMIT 1", id);
  const line = (t: number) => all<{ player: string; shirt: number | null; position: string | null }>("SELECT player, shirt, position FROM lineups WHERE fixture_id = ? AND team_id = ? AND started = 1 ORDER BY shirt", id, t).map((p) => ({ ...p }));
  const home = line(x.h as number), away = line(x.a as number), k = o ? 1 / o.o1 + 1 / o.ox + 1 / o.o2 : 1;
  return {
    ...toResult(r), venue: x.venue as string | null, referee: x.referee as string | null,
    stats: s ? ([["Shots", "hs", "as"], ["Shots on target", "hst", "ast"], ["Corners", "hc", "ac"], ["Fouls", "hf", "af"], ["Yellow cards", "hy", "ay"], ["Red cards", "hr", "ar"]] as const).filter(([, a, b]) => s[a] != null && s[b] != null).map(([label, a, b]) => ({ label, h: s[a] as number, a: s[b] as number })) : [],
    xg: g ? [g.home, g.away] : null, hasShots: !!one("SELECT 1 FROM shots WHERE fixture_id = ? LIMIT 1", id),
    model: m ? { p: [m.ph, m.pd, m.pa] as Triple, score: [m.score_h, m.score_a] as [number, number], made: "test" } : null,
    market: o ? [1 / o.o1 / k, 1 / o.ox / k, 1 / o.o2 / k] : null, lineups: home.length && away.length ? { home, away } : null,
  };
}

// ---------- ratings ----------

/** Where a club stands among rated European clubs. The raw values only feed the match estimate; they're never shown. */
export interface ClubRating { attackRank: number; defenceRank: number; rank: number; of: number; raw: { attack: number; defence: number }; matches: number; last: string }
interface Rated { id: number; attack: number; defence: number; matches: number; last: string; country: string }
const EUROPEAN = new Set(Object.values(COUNTRIES));
const field = () => untilNextImport("ratings", () => {
  const rows = all<Rated & R>(`SELECT r.team_id AS id, r.attack, r.defence, r.matches, r.last_match AS last, t.country FROM club_ratings r JOIN teams t ON t.id = r.team_id WHERE r.date = (SELECT max(date) FROM club_ratings) AND r.matches >= 20`).filter((r) => EUROPEAN.has(r.country)), sort = (f: (r: Rated) => number) => rows.map(f).sort((a, b) => a - b);
  return { attack: sort((r) => r.attack), defence: sort((r) => r.defence), overall: sort((r) => r.attack + r.defence) };
});
export function getRating(id: number): ClubRating | null {
  const r = one<R>("SELECT * FROM club_ratings WHERE team_id = ? AND date = (SELECT max(date) FROM club_ratings)", id);
  if (!r || (r.matches as number) < 20) return null;
  const f = field(), a = r.attack as number, d = r.defence as number, place = (l: number[], v: number) => l.filter((x) => x > v + 1e-9).length + 1;
  return { attackRank: place(f.attack, a), defenceRank: place(f.defence, d), rank: place(f.overall, a + d), of: f.overall.length, raw: { attack: a, defence: d }, matches: r.matches as number, last: r.last_match as string };
}
export const getRatingReport = (): RatingReport | null => { const r = one<{ report: string }>("SELECT report FROM club_rating_report WHERE id = 1"); return r ? JSON.parse(r.report) : null; };

export interface Forecast { home: Triple; neutral: Triple; goals: [number, number]; score: [number, number]; scoreP: number }
/** One club's league season, counted from results. */
export interface Season { season: string; comp: string; tier: number; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; clean: number }
export interface Form { date: string; home: boolean; opponent: string; gf: number; ga: number; comp: string; id: number }
export interface Duel {
  home: TeamHit; away: TeamHit; meetings: ResultRow[]; record: { home: number; draw: number; away: number; hg: number; ag: number };
  ratings: [ClubRating | null, ClubRating | null]; comparable: boolean; history: { labels: string[]; home: (number | null)[]; away: (number | null)[] } | null; seasons: [Season | null, Season | null]; forecast: Forecast | null;
  form: [Form[], Form[]]; next: { id: number; date: string; kickoff: string | null; comp: string } | null; lastSeason: string | null;
}
export function getTeam(id: number): TeamHit | null {
  const t = one<R>("SELECT id, display_name AS name, country, crest_url AS crest FROM teams WHERE id = ?", currentId(id));
  return t ? { id: t.id as number, name: t.name as string, country: t.country as string, crest: t.crest as string | null } : null;
}
export const tally = (list: { home: { id: number }; hg: number; ag: number }[], id: number) => list.reduce((t, m) => {
  const us = m.home.id === id ? m.hg : m.ag, them = m.home.id === id ? m.ag : m.hg;
  t.hg += us; t.ag += them; if (us > them) t.home++; else if (us === them) t.draw++; else t.away++;
  return t;
}, { home: 0, draw: 0, away: 0, hg: 0, ag: 0 });
const getForm = (id: number): Form[] => all<R>(`${RESULT} WHERE f.status = 'finished' AND (f.home_id IN (${clubIds(id)}) OR f.away_id IN (${clubIds(id)})) ORDER BY f.date DESC LIMIT 10`).map(toResult)
  .map((m) => { const h = m.home.id === id; return { id: m.id, date: m.date, home: h, opponent: h ? m.away.name : m.home.name, gf: h ? m.hg : m.ag, ga: h ? m.ag : m.hg, comp: m.compName }; });

/** Every league season on record, oldest first. Play-offs and cups aren't in it. */
export function getSeasons(id: number): Season[] {
  const x = clubIds(id).join(",");
  return all<Season & R>(`SELECT season, comp, tier, count(*) AS played, sum(gf > ga) AS won, sum(gf = ga) AS drawn, sum(gf < ga) AS lost, sum(gf) AS gf, sum(ga) AS ga, sum(ga = 0) AS clean FROM (
    SELECT f.season, c.name AS comp, c.tier, CASE WHEN f.home_id IN (${x}) THEN f.hg ELSE f.ag END AS gf, CASE WHEN f.home_id IN (${x}) THEN f.ag ELSE f.hg END AS ga
    FROM fixtures f JOIN competitions c ON c.id = f.competition_id WHERE f.status = 'finished' AND c.country NOT IN ('Europe', 'International') AND (f.home_id IN (${x}) OR f.away_id IN (${x}))
  ) GROUP BY season, comp ORDER BY season`);
}
export const pointsPerGame = (s: Pick<Season, "won" | "drawn" | "played">): number => (3 * s.won + s.drawn) / s.played;

export function getDuel(a: number, b: number): Duel | null {
  const home = getDb() && getTeam(a), away = getDb() && getTeam(b);
  if (!home || !away || home.id === away.id) return null;
  const meetings = getMeetings(home.id, away.id), ratings: Duel["ratings"] = [getRating(home.id), getRating(away.id)], report = getRatingReport();
  // Leagues outside Europe never meet the European ones in this data, so nothing says how they compare.
  const comparable = home.country === away.country || (EUROPEAN.has(home.country) && EUROPEAN.has(away.country));
  let forecast: Forecast | null = null;
  if (ratings[0] && ratings[1] && comparable) {
    const base = report?.base ?? Math.log(1.32), g = expectedGoals(ratings[0].raw, ratings[1].raw, base, false), n = expectedGoals(ratings[0].raw, ratings[1].raw, base, true), grid = scoreMatrix(g[0], g[1], -0.05);
    let best: [number, number] = [0, 0];
    grid.forEach((row, i) => row.forEach((p, j) => { if (p > grid[best[0]][best[1]]) best = [i, j]; }));
    forecast = { home: resultChances(...g), neutral: resultChances(...n), goals: g, score: best, scoreP: grid[best[0]][best[1]] };
  }
  const mine = getSeasons(home.id), theirs = getSeasons(away.id), byYear = (l: Season[]) => new Map(l.filter((s) => s.tier === 1).map((s) => [s.season.slice(0, 4), Math.round(100 * pointsPerGame(s)) / 100]));
  const h = byYear(mine), w = byYear(theirs), first = Math.min(...[...h.keys(), ...w.keys()].map(Number)), last = Math.max(...[...h.keys(), ...w.keys()].map(Number));
  const years = h.size && w.size ? Array.from({ length: last - first + 1 }, (_, i) => String(first + i)) : [];
  // A club's last season on record only counts as "this season" if it is still going on.
  const live = (l: Season[]) => { const s = l.at(-1); return s && Number(s.season.slice(0, 4)) >= new Date().getFullYear() - 1 ? s : null; };
  const next = one<R>(`SELECT f.id, f.date, f.kickoff, c.name AS comp FROM fixtures f JOIN competitions c ON c.id = f.competition_id WHERE f.status = 'scheduled' AND f.date >= date('now') AND ((f.home_id = ?1 AND f.away_id = ?2) OR (f.home_id = ?2 AND f.away_id = ?1)) AND EXISTS (SELECT 1 FROM predictions WHERE fixture_id = f.id) ORDER BY f.date LIMIT 1`, home.id, away.id);
  return {
    home, away, meetings, record: tally(meetings, home.id), ratings, comparable, forecast,
    history: years.length > 2 ? { labels: years, home: years.map((y) => h.get(y) ?? null), away: years.map((y) => w.get(y) ?? null) } : null, seasons: [live(mine), live(theirs)],
    form: [getForm(home.id), getForm(away.id)], next: next ? { id: next.id as number, date: next.date as string, kickoff: next.kickoff as string | null, comp: next.comp as string } : null, lastSeason: meetings[0]?.season ?? null,
  };
}

// ---------- squads ----------
export const hasSquad = (id: number): boolean => !!one("SELECT 1 FROM squads WHERE team_id = ?", id);

export interface Member {
  shirt: number | null; name: string; line: Line | null; roles: Role[]; nation: string | null; age: number | null; since: number | null;
  apps: number | null; goals: number | null; caps: number | null; capGoals: number | null; country: string | null; updated: string | null; photo: string | null; credit: string | null; page: string | null;
  /** This season, where a source counts it. */
  season: { games: number | null; minutes: number | null; goals: number | null; assists: number | null; cleanSheets: number | null; saves: number | null; provider: "fpl" | "openligadb" | "wikipedia"; key: string | null } | null;
  /** UEFA competitions this season, kept apart from the league. */
  europe: { games: number; goals: number } | null;
}
export interface Squad { status: "ok" | "no-page" | "no-squad" | "unavailable"; page: string | null; fetched: string | null; members: Member[]; order: "minutes" | "games" | "record"; season: string | null; seasonFrom: string | null; europe: string | null }

interface Known { id: number; name: string; source: string; minutes: number | null; goals: number | null; assists: number | null; clean: number | null; saves: number | null; season: string }
/** Finds the one player a short name like "B.Fernandes" can mean. Two candidates means no answer. */
export function matchPlayer<T extends { name: string }>(full: string, list: T[]): T | null {
  const words = fold(full).split(" "), hits = list.filter((p) => { const w = fold(p.name.replace(/\./g, " ")).split(" ").filter(Boolean); return w.every((x) => (x.length === 1 ? words[0].startsWith(x) : words.includes(x))); });
  if (hits.length === 1) return hits[0];
  return hits.find((p) => fold(p.name) === fold(full)) ?? null;
}

export async function getSquad(teamId: number): Promise<Squad> {
  const db = getDb(), none: Squad = { status: "unavailable", page: null, fetched: null, members: [], order: "record", season: null, seasonFrom: null, europe: null };
  if (!db) return none;
  let failed = false;
  // The fetch carries on in the background if it is slow, so a reload soon after finds the squad ready.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<"slow">((r) => { timer = setTimeout(() => r("slow"), 25_000); }), job = ensureSquad(db, teamId);
  job.catch(() => {});
  try { failed = (await Promise.race([job, slow])) === "slow"; } catch { failed = true; } finally { clearTimeout(timer); }
  const s = one<{ status: Squad["status"]; page: string | null; fetched_at: string; season: string | null; season_from: string | null; europe: string | null }>("SELECT status, page, fetched_at, season, season_from, europe FROM squads WHERE team_id = ?", teamId);
  if (!s) return failed ? none : { ...none, status: "no-page" };
  const known = all<Known & R>(`SELECT p.id, p.name, 'fpl' AS source, s.minutes, s.goals, s.assists, s.clean_sheets AS clean, s.saves, s.season FROM players p JOIN player_stats s ON s.player_id = p.id WHERE p.source = 'fpl' AND p.team_id = ?1 AND s.season = (SELECT max(season) FROM player_stats)
    UNION ALL SELECT p.id, p.name, p.source, x.minutes, x.goals, x.assists, NULL, NULL, x.season FROM players p JOIN player_totals x ON x.player_id = p.id WHERE p.source = 'openligadb' AND x.team_id = ?1 AND x.season = (SELECT max(season) FROM player_totals)`, teamId);
  const fpl = known.some((k) => k.source === "fpl"), now = Date.now();
  const members = all<R>("SELECT * FROM squad_players WHERE team_id = ? ORDER BY idx", teamId).map((p): Member => {
    const line = p.position as Line | null, k = matchPlayer(p.name as string, known);
    return {
      shirt: p.shirt as number | null, name: p.name as string, line, roles: rolesFrom(p.roles as string | null, line), nation: p.nation as string | null, age: p.born ? Math.floor((now - Date.parse(p.born as string)) / 31_557_600_000) : null, since: p.since as number | null,
      apps: p.apps as number | null, goals: p.goals as number | null, caps: p.caps as number | null, capGoals: p.cap_goals as number | null, country: p.country as string | null, updated: p.updated as string | null, photo: p.photo as string | null, credit: p.photo_page as string | null, page: p.page as string | null,
      europe: p.europe_apps != null && p.europe_goals != null ? { games: p.europe_apps as number, goals: p.europe_goals as number } : null,
      season: k || p.season_apps != null ? { games: p.season_apps as number | null, minutes: k?.minutes ?? null, goals: k?.goals ?? (p.season_goals as number | null), assists: k?.assists ?? null, cleanSheets: k?.clean ?? null, saves: k?.saves ?? null, provider: (k?.source ?? "wikipedia") as "fpl" | "openligadb" | "wikipedia", key: k?.source === "fpl" && (k.minutes ?? 0) > 0 ? `${k.id}~ENG1~${k.season}` : null } : null,
    };
  });
  const order = fpl ? "minutes" : members.some((p) => p.season?.games) ? "games" : "record";
  return { status: s.status, page: s.page, fetched: s.fetched_at, members: members.sort((a, b) => importance(b, order) - importance(a, order)), order, season: s.season, seasonFrom: s.season_from, europe: s.europe || null };
}
/** Who comes first in a position: minutes this season if known, then league games this season, otherwise league games per season at the club. */
export function importance(p: Pick<Member, "season" | "apps" | "since">, by: Squad["order"], today = new Date()): number {
  if (by === "minutes") return p.season?.minutes ?? -1;
  if (by === "games") return p.season?.games ?? -1;
  if (p.apps == null) return -1;
  const years = p.since ? today.getFullYear() + today.getMonth() / 12 - (p.since + 0.58) : 3;
  return p.apps / Math.max(0.5, years);
}
export { searchTeams, splitPair };
export type { TeamHit };
