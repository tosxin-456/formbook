// Everything the pages read. Returns null when there is no database yet, so pages can say what to do about it.
import { getDb } from "./db.ts";
import { COMPETITION_BY_ID, SOURCES, type SourceInfo } from "./registry.ts";
import { fairOdds } from "./model/metrics.ts";
import type { PredictionDetail } from "./model/predict.ts";
import type { Report } from "./model/train.ts";
import { isReady } from "./sync.ts";

export interface TeamRef { id: number; name: string; crest: string | null }
export type Triple = [number, number, number];
export type Signal = "home" | "away" | "draw" | "over" | "under" | "btts" | "market" | "uncertain";

export interface MatchCard {
  id: number; comp: string; compName: string; country: string; tier: number;
  date: string; kickoff: string | null;
  home: TeamRef; away: TeamRef;
  p: Triple; score: [number, number]; scoreP: number; xg: [number, number];
  over25: number; btts: number; confidence: number; disagreement: number;
  /** Bookmakers' average, margin removed. */
  market: Triple | null;
  signals: Signal[];
}

type R = Record<string, string | number | null>;
export const all = <T = R>(sql: string, ...args: (string | number | null)[]): T[] => (getDb()?.prepare(sql).all(...args) ?? []) as T[];
export const one = <T = R>(sql: string, ...args: (string | number | null)[]): T | undefined => getDb()?.prepare(sql).get(...args) as T | undefined;

let reportCache: { id: string; report: Report } | null = null;
export function getReport(): Report | null {
  const row = one<{ id: string }>("SELECT id FROM model_versions WHERE active = 1 ORDER BY created_at DESC LIMIT 1");
  if (!row) return null;
  if (reportCache?.id !== row.id) reportCache = { id: row.id, report: JSON.parse(one<{ report: string }>("SELECT report FROM model_versions WHERE id = ?", row.id)!.report) };
  return reportCache.report;
}

/**
 * A high probability alone isn't enough. The same kind of call has to have come in often enough
 * in the test seasons, over enough matches, and this match needs solid data behind it.
 */
export function signalsFor(m: Omit<MatchCard, "signals">, report: Report | null): Signal[] {
  const out: Signal[] = [];
  const solid = m.confidence >= 50;
  const value = { home: m.p[0], away: m.p[2], over: m.over25, under: 1 - m.over25, btts: m.btts };
  for (const s of report?.strong ?? []) if (solid && value[s.outcome] >= s.from && s.n >= 200 && s.low >= s.from - 0.03) out.push(s.outcome);
  if (solid && m.p[1] >= 0.3 && Math.max(m.p[0], m.p[2]) < 0.42) out.push("draw");
  if (m.market && Math.max(...m.p.map((p, i) => Math.abs(p - m.market![i]))) >= 0.08) out.push("market");
  if (!solid || m.disagreement >= 0.13) out.push("uncertain");
  return out;
}

const CARD = `SELECT f.id, f.competition_id AS comp, c.name AS compName, c.country, c.tier, f.date, f.kickoff,
    h.id AS hid, h.display_name AS hname, h.crest_url AS hcrest, a.id AS aid, a.display_name AS aname, a.crest_url AS acrest,
    p.ph, p.pd, p.pa, p.lh, p.la, p.score_h, p.score_a, p.over25, p.btts, p.confidence,
    json_extract(p.detail, '$.markets.scorelines[0].p') AS scoreP, json_extract(p.detail, '$.disagreement') AS disagreement,
    (SELECT o1 || ',' || ox || ',' || o2 FROM odds o WHERE o.fixture_id = f.id AND o.market = '1x2' AND o.bookmaker = 'average' AND o.phase = 'pre' LIMIT 1) AS odds
  FROM fixtures f JOIN competitions c ON c.id = f.competition_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
  JOIN predictions p ON p.id = (SELECT max(id) FROM predictions WHERE fixture_id = f.id)`;

function toCard(r: R, report: Report | null): MatchCard {
  const odds = r.odds ? String(r.odds).split(",").map(Number) : null;
  const card = {
    id: r.id as number, comp: r.comp as string, compName: r.compName as string, country: r.country as string, tier: r.tier as number, date: r.date as string, kickoff: r.kickoff as string | null,
    home: { id: r.hid as number, name: r.hname as string, crest: r.hcrest as string | null }, away: { id: r.aid as number, name: r.aname as string, crest: r.acrest as string | null },
    p: [r.ph, r.pd, r.pa] as Triple, score: [r.score_h, r.score_a] as [number, number], scoreP: r.scoreP as number, xg: [r.lh, r.la] as [number, number],
    over25: r.over25 as number, btts: r.btts as number, confidence: r.confidence as number, disagreement: r.disagreement as number,
    market: odds ? (fairOdds(odds) as Triple) : null,
  };
  return { ...card, signals: signalsFor(card, report) };
}

/** Predicted matches that haven't kicked off, soonest first. */
export function getUpcoming(): MatchCard[] | null {
  if (!getDb()) return null;
  const now = new Date().toISOString(), report = getReport();
  return all(`${CARD} WHERE f.status = 'scheduled' AND f.date >= ? AND (f.kickoff IS NULL OR f.kickoff > ?) ORDER BY f.date, f.kickoff, c.tier, c.country, h.name`, now.slice(0, 10), now).map((r) => toCard(r, report));
}
export function getCards(ids: number[]): MatchCard[] {
  const report = getReport();
  return ids.map((id) => one(`${CARD} WHERE f.id = ?`, id)).filter((r): r is R => !!r).map((r) => toCard(r, report));
}

export interface PlayedMatch {
  id: number; date: string; home: boolean; opponent: string; gf: number; ga: number;
  sf: number | null; sa: number | null; stf: number | null; sta: number | null; cf: number | null; ca: number | null; yc: number | null; rc: number | null;
  xf: number | null; xa: number | null;
}
export function getRecentMatches(teamId: number, before: string, n = 15): PlayedMatch[] {
  return all(`SELECT f.id, f.date, f.home_id = ?1 AS home, CASE WHEN f.home_id = ?1 THEN a.display_name ELSE h.display_name END AS opponent, f.hg, f.ag,
      s.hs, s."as" AS "as", s.hst, s.ast, s.hc, s.ac, s.hy, s.ay, s.hr, s.ar, x.home AS xh, x.away AS xa
    FROM fixtures f JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    LEFT JOIN match_stats s ON s.fixture_id = f.id AND s.source = 'football-data-uk'
    LEFT JOIN match_xg x ON x.fixture_id = f.id AND x.source = 'football-data-uk'
    WHERE f.status = 'finished' AND f.date < ?2 AND (f.home_id = ?1 OR f.away_id = ?1) ORDER BY f.date DESC LIMIT ?3`, teamId, before, n).map((r) => {
    const h = !!r.home, q = (x: string, y: string) => (h ? r[x] : r[y]) as number | null;
    return { id: r.id as number, date: r.date as string, home: h, opponent: r.opponent as string, gf: q("hg", "ag")!, ga: q("ag", "hg")!, sf: q("hs", "as"), sa: q("as", "hs"), stf: q("hst", "ast"), sta: q("ast", "hst"), cf: q("hc", "ac"), ca: q("ac", "hc"), yc: q("hy", "ay"), rc: q("hr", "ar"), xf: q("xh", "xa"), xa: q("xa", "xh") };
  });
}

export interface TableRow { teamId: number; name: string; crest: string | null; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number }
/** Built from results. Doesn't know about points deductions or leagues that split mid-season. */
export function getTable(comp: string, season: string, before = "9999"): TableRow[] {
  const t = new Map<number, TableRow>();
  for (const r of all(`SELECT f.home_id AS h, f.away_id AS a, f.hg, f.ag, h.display_name AS hn, a.display_name AS an, h.crest_url AS hc, a.crest_url AS ac FROM fixtures f JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id WHERE f.competition_id = ? AND f.season = ? AND f.status = 'finished' AND f.date < ?`, comp, season, before)) {
    for (const [id, name, crest, gf, ga] of [[r.h, r.hn, r.hc, r.hg, r.ag], [r.a, r.an, r.ac, r.ag, r.hg]] as [number, string, string | null, number, number][]) {
      const x = t.get(id) ?? { teamId: id, name, crest, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 };
      x.played++; x.gf += gf; x.ga += ga;
      if (gf > ga) { x.won++; x.points += 3; } else if (gf === ga) { x.drawn++; x.points++; } else x.lost++;
      t.set(id, x);
    }
  }
  return [...t.values()].sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.name.localeCompare(b.name));
}

export interface Meeting { date: string; home: string; away: string; homeId: number; hg: number; ag: number; comp: string }
export interface Absence { name: string; photo: string | null; position: string | null; status: string; chance: number | null; reason: string | null; minutes: number | null; goals: number | null; assists: number | null }
export interface OddsView { average: Triple; best: Triple | null; fair: Triple; margin: number; ou: { over: number; under: number; fairOver: number } | null; books: { bookmaker: string; phase: string; odds: Triple }[] }
export interface MatchView {
  card: MatchCard; season: string; venue: string | null; referee: string | null; status: string; result: [number, number] | null; half: [number, number] | null;
  detail: PredictionDetail; predictedAt: string; modelVersion: string; sources: string[]; versions: { at: string; p: Triple; model: string }[];
  recent: { home: PlayedMatch[]; away: PlayedMatch[] }; table: TableRow[]; meetings: Meeting[]; absences: { home: Absence[]; away: Absence[] } | null; odds: OddsView | null; eventMatch: boolean;
}

function getAbsences(teamId: number): Absence[] {
  return all<Absence & R>(`SELECT p.name, p.photo_url AS photo, p.position, v.status, v.chance, v.reason, s.minutes, s.goals, s.assists
    FROM players p JOIN availability v ON v.player_id = p.id AND v.seen_at = (SELECT max(seen_at) FROM availability WHERE player_id = p.id)
    LEFT JOIN player_stats s ON s.player_id = p.id
    WHERE p.team_id = ? AND v.status IN ('i', 's', 'd') ORDER BY COALESCE(s.minutes, 0) DESC LIMIT 8`, teamId);
}
export function getOdds(fixtureId: number): OddsView | null {
  const rows = all<{ bookmaker: string; phase: string; market: string; o1: number; ox: number | null; o2: number }>("SELECT bookmaker, phase, market, o1, ox, o2 FROM odds WHERE fixture_id = ? ORDER BY captured_at DESC", fixtureId);
  const res = rows.filter((r) => r.market === "1x2" && r.ox != null), avg = res.find((r) => r.bookmaker === "average" && r.phase === "pre") ?? res.find((r) => r.bookmaker === "average");
  if (!avg) return null;
  const t = (r: { o1: number; ox: number | null; o2: number }): Triple => [r.o1, r.ox!, r.o2];
  const best = res.find((r) => r.bookmaker === "best" && r.phase === avg.phase), ou = rows.find((r) => r.market === "ou2.5" && r.bookmaker === "average");
  return { average: t(avg), best: best ? t(best) : null, fair: fairOdds(t(avg)) as Triple, margin: 1 / avg.o1 + 1 / avg.ox! + 1 / avg.o2 - 1, ou: ou ? { over: ou.o1, under: ou.o2, fairOver: fairOdds([ou.o1, ou.o2])[0] } : null, books: res.map((r) => ({ bookmaker: r.bookmaker, phase: r.phase, odds: t(r) })) };
}

export function getMatch(id: number): MatchView | null {
  const card = getCards([id])[0];
  if (!card) return null;
  const f = one("SELECT season, venue, referee, status, hg, ag, hthg, htag FROM fixtures WHERE id = ?", id)!;
  const versions = all("SELECT predicted_at, model_version, ph, pd, pa, sources, detail FROM predictions WHERE fixture_id = ? ORDER BY id DESC", id), latest = versions[0];
  const done = f.status === "finished";
  return {
    card, season: f.season as string, venue: f.venue as string | null, referee: f.referee as string | null, status: f.status as string,
    result: done ? [f.hg as number, f.ag as number] : null, half: done && f.hthg != null ? [f.hthg as number, f.htag as number] : null,
    detail: JSON.parse(latest.detail as string), predictedAt: latest.predicted_at as string, modelVersion: latest.model_version as string, sources: JSON.parse(latest.sources as string),
    versions: versions.map((v) => ({ at: v.predicted_at as string, model: v.model_version as string, p: [v.ph, v.pd, v.pa] as Triple })),
    recent: { home: getRecentMatches(card.home.id, card.date), away: getRecentMatches(card.away.id, card.date) },
    table: getTable(card.comp, f.season as string, card.date),
    meetings: all<Meeting & R>(`SELECT f.date, h.display_name AS home, a.display_name AS away, f.home_id AS homeId, f.hg, f.ag, c.name AS comp FROM fixtures f JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id JOIN competitions c ON c.id = f.competition_id
      WHERE f.status = 'finished' AND f.date < ?3 AND ((f.home_id = ?1 AND f.away_id = ?2) OR (f.home_id = ?2 AND f.away_id = ?1)) ORDER BY f.date DESC LIMIT 8`, card.home.id, card.away.id, card.date),
    absences: card.comp === "ENG1" ? { home: getAbsences(card.home.id), away: getAbsences(card.away.id) } : null,
    odds: getOdds(id), eventMatch: !!one("SELECT 1 FROM shots WHERE fixture_id = ? LIMIT 1", id),
  };
}

// ---------- prediction history ----------

export interface HistoryRow { id: number; date: string; compName: string; home: string; away: string; p: Triple; score: [number, number]; confidence: number; model: string; at: string; result: [number, number] | null }
/** One line per fixture: the last prediction made before it kicked off. */
const FINAL_PREDICTION = `(SELECT id FROM predictions q WHERE q.fixture_id = f.id AND q.predicted_at < COALESCE(f.kickoff, f.date || 'T23:59') ORDER BY id DESC LIMIT 1)`;
export function getHistory(limit = 200): HistoryRow[] {
  return all(`SELECT f.id, f.date, c.name AS compName, h.display_name AS home, a.display_name AS away, p.ph, p.pd, p.pa, p.score_h, p.score_a, p.confidence, p.model_version, p.predicted_at, f.status, f.hg, f.ag
    FROM fixtures f JOIN predictions p ON p.id = ${FINAL_PREDICTION} JOIN competitions c ON c.id = f.competition_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    WHERE f.id IN (SELECT DISTINCT fixture_id FROM predictions) AND f.status = 'finished' ORDER BY f.date DESC, f.id LIMIT ?`, limit).map((r) => ({
    id: r.id as number, date: r.date as string, compName: r.compName as string, home: r.home as string, away: r.away as string, p: [r.ph, r.pd, r.pa] as Triple, score: [r.score_h, r.score_a] as [number, number],
    confidence: r.confidence as number, model: r.model_version as string, at: r.predicted_at as string, result: [r.hg, r.ag] as [number, number],
  }));
}
export function getPredictionCounts() {
  return one<{ total: number; fixtures: number; waiting: number; first: string | null }>(`SELECT (SELECT count(*) FROM predictions) AS total, (SELECT count(DISTINCT fixture_id) FROM predictions) AS fixtures,
    (SELECT count(DISTINCT p.fixture_id) FROM predictions p JOIN fixtures f ON f.id = p.fixture_id WHERE f.status = 'scheduled') AS waiting, (SELECT min(predicted_at) FROM predictions) AS first`);
}
export interface BacktestRow { id: number; date: string; home: string; away: string; p: Triple; score: [number, number]; result: [number, number]; confidence: number }
export function getBacktestRows(comp: string, limit = 60): BacktestRow[] {
  return all(`SELECT f.id, f.date, h.display_name AS home, a.display_name AS away, b.*, f.hg, f.ag FROM backtest_predictions b JOIN fixtures f ON f.id = b.fixture_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    WHERE b.model_version = (SELECT id FROM model_versions WHERE active = 1 ORDER BY created_at DESC LIMIT 1) AND f.competition_id = ? ORDER BY f.date DESC LIMIT ?`, comp, limit)
    .map((r) => ({ id: r.id as number, date: r.date as string, home: r.home as string, away: r.away as string, p: [r.ph, r.pd, r.pa] as Triple, score: [r.score_h, r.score_a] as [number, number], result: [r.hg, r.ag] as [number, number], confidence: r.confidence as number }));
}
export function getModelVersions() {
  return all<{ id: string; created_at: string; trained_through: string; active: number; predictions: number }>("SELECT id, created_at, trained_through, active, (SELECT count(*) FROM predictions WHERE model_version = m.id) AS predictions FROM model_versions m ORDER BY created_at DESC LIMIT 12");
}

// ---------- data centre ----------

export interface SourceStatus {
  info: SourceInfo; ready: boolean; state: "connected" | "partial" | "failed" | "never" | "needs-key" | "not-used" | "running";
  lastAttempt: string | null; lastSuccess: string | null; note: string | null; failedRequests: number; requests: number; quota: { remaining: number; limit: number | null } | null;
  records: number; competitions: number; seasons: [string, string] | null; missingFiles: number;
}
export function getSources(): SourceStatus[] {
  const state = new Map(all("SELECT * FROM sources").map((r) => [r.id as string, r]));
  const cover = new Map(all("SELECT s.source, count(*) AS n, count(DISTINCT f.competition_id) AS comps, min(f.season) AS a, max(f.season) AS b FROM fixture_sources s JOIN fixtures f ON f.id = s.fixture_id GROUP BY s.source").map((r) => [r.source as string, r]));
  const running = new Set(all("SELECT DISTINCT source FROM sync_runs WHERE status = 'running' AND started_at > ?", new Date(Date.now() - 30 * 60_000).toISOString()).map((r) => r.source as string));
  const missing = one<{ n: number }>("SELECT count(*) AS n FROM raw_files WHERE sha = 'missing' OR (records = 0 AND skipped > 0)")?.n ?? 0;
  return SOURCES.map((info) => {
    const s = state.get(info.id), c = cover.get(info.id), ready = isReady(info.id), st = (s?.status as string) ?? "never";
    return {
      info, ready, state: info.access === "blocked" ? "not-used" : running.has(info.id) ? "running" : !ready ? "needs-key" : st === "ok" ? "connected" : (st as "partial" | "failed" | "never"),
      lastAttempt: (s?.last_attempt as string) ?? null, lastSuccess: (s?.last_success as string) ?? null, note: (s?.note as string) ?? null, failedRequests: (s?.failed_requests as number) ?? 0, requests: (s?.requests as number) ?? 0,
      quota: s?.quota_remaining != null ? { remaining: s.quota_remaining as number, limit: s.quota_limit as number | null } : null,
      records: (c?.n as number) ?? 0, competitions: (c?.comps as number) ?? 0, seasons: c ? [c.a as string, c.b as string] : null, missingFiles: info.id === "football-data-uk" ? missing : 0,
    };
  });
}
export function getRuns(limit = 25) {
  return all<{ id: number; source: string; job: string; started_at: string; finished_at: string | null; status: string; read: number; inserted: number; updated: number; duplicates: number; rejected: number; failed: number; message: string | null }>("SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?", limit)
    .map((r) => ({ ...r, log: all<{ at: string; level: string; message: string }>("SELECT at, level, message FROM sync_log WHERE run_id = ? ORDER BY id LIMIT 60", r.id).map((l) => ({ ...l })) }));
}
// Counting a few hundred thousand matches takes over a second, so the counts are kept until an import finishes.
const kept = new Map<string, { stamp: string; value: unknown }>();
export function untilNextImport<T>(key: string, work: () => T): T {
  const stamp = String(one<{ v: string }>("SELECT count(*) || '|' || COALESCE(max(finished_at), '') AS v FROM sync_runs WHERE finished_at IS NOT NULL")?.v), hit = kept.get(key);
  if (hit?.stamp === stamp) return hit.value as T;
  const value = work();
  kept.set(key, { stamp, value });
  return value;
}

export const getInventory = () => untilNextImport("inventory", countInventory);
function countInventory() {
  return one<Record<"fixtures" | "finished" | "teams" | "players" | "stats" | "odds" | "xg" | "shots" | "lineups" | "conflicts" | "duplicates", number>>(`SELECT (SELECT count(*) FROM fixtures) AS fixtures, (SELECT count(*) FROM fixtures WHERE status = 'finished') AS finished, (SELECT count(*) FROM teams) AS teams, (SELECT count(*) FROM players) AS players,
    (SELECT count(*) FROM match_stats) AS stats, (SELECT count(*) FROM odds) AS odds, (SELECT count(*) FROM match_xg) AS xg, (SELECT count(*) FROM shots) AS shots, (SELECT count(*) FROM lineups) AS lineups, (SELECT count(*) FROM conflicts) AS conflicts,
    (SELECT count(*) FROM (SELECT 1 FROM fixtures f JOIN fixtures g ON g.home_id = f.home_id AND g.away_id = f.away_id AND g.competition_id = f.competition_id AND g.id > f.id AND g.date BETWEEN f.date AND date(f.date, '+3 days'))) AS duplicates`);
}
export const getCoverage = () => untilNextImport("coverage", countCoverage);
function countCoverage() {
  return all<{ id: string; name: string; country: string; tier: number; matches: number; first: string; last: string; shots: number; odds: number }>(`SELECT c.id, c.name, c.country, c.tier, count(*) AS matches, min(f.season) AS first, max(f.date) AS last,
      1.0 * sum(EXISTS (SELECT 1 FROM match_stats s WHERE s.fixture_id = f.id AND s.hst IS NOT NULL)) / count(*) AS shots, 1.0 * sum(EXISTS (SELECT 1 FROM odds o WHERE o.fixture_id = f.id)) / count(*) AS odds
    FROM fixtures f JOIN competitions c ON c.id = f.competition_id WHERE f.status = 'finished' GROUP BY c.id ORDER BY matches DESC`);
}
export function getConflicts() {
  return all<{ date: string; home: string; away: string; source: string; value: string; kept_source: string; kept_value: string }>("SELECT f.date, h.display_name AS home, a.display_name AS away, x.source, x.value, x.kept_source, x.kept_value FROM conflicts x JOIN fixtures f ON f.id = x.fixture_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id ORDER BY x.seen_at DESC LIMIT 50");
}

// ---------- event data ----------

export interface EventMatch { id: number; comp: string; date: string; home: string; away: string; hg: number; ag: number; xh: number; xa: number }
export function getEventMatches(): EventMatch[] {
  return all<EventMatch & R>(`SELECT f.id, c.name AS comp, f.date, h.display_name AS home, a.display_name AS away, f.hg, f.ag, x.home AS xh, x.away AS xa FROM match_xg x JOIN fixtures f ON f.id = x.fixture_id JOIN competitions c ON c.id = f.competition_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    WHERE x.source = 'statsbomb' ORDER BY f.date DESC, f.id`).map((r) => ({ ...r }));
}
export interface Shot { home: boolean; player: string; minute: number; x: number; y: number; xg: number; outcome: string; play: string; body: string | null }
export interface EventStats { passes: number; passes_completed: number; final_third_passes: number; box_entries: number; possession: number; sequences: number; pressures: number; high_pressures: number; tackles: number; interceptions: number; set_piece_xg: number; open_play_xg: number }
export function getEventMatch(id: number) {
  const match = getEventMatches().find((m) => m.id === id);
  if (!match) return null;
  const f = one<{ h: number; a: number; venue: string | null }>("SELECT home_id AS h, away_id AS a, venue FROM fixtures WHERE id = ?", id)!;
  const stats = (t: number) => ({ ...one<EventStats>("SELECT * FROM event_team_stats WHERE fixture_id = ? AND team_id = ?", id, t)! });
  const lineup = (t: number) => all<{ player: string; shirt: number; position: string | null }>("SELECT player, shirt, position FROM lineups WHERE fixture_id = ? AND team_id = ? AND started = 1 ORDER BY shirt", id, t).map((r) => ({ ...r }));
  return {
    match, venue: f.venue, home: { stats: stats(f.h), lineup: lineup(f.h) }, away: { stats: stats(f.a), lineup: lineup(f.a) },
    shots: all(`SELECT team_id = ? AS home, player, minute, x, y, xg, outcome, play, body FROM shots WHERE fixture_id = ? ORDER BY idx`, f.h, id).map((s) => ({ ...s, home: !!s.home })) as unknown as Shot[],
  };
}

// ---------- link to the Fantasy Premier League pages ----------

/** This platform's prediction for an FPL fixture, so player points and match pages never disagree. */
export function getFplPrediction(fplFixtureId: number) {
  try {
    const r = one(`SELECT p.fixture_id, p.ph, p.pd, p.pa, p.lh, p.la, p.detail, f.home_id, f.away_id, f.season FROM fixture_sources s JOIN fixtures f ON f.id = s.fixture_id JOIN predictions p ON p.id = (SELECT max(id) FROM predictions WHERE fixture_id = s.fixture_id)
      WHERE s.source = 'fpl' AND s.source_ref = ? AND f.season = (SELECT max(season) FROM fixtures WHERE competition_id = 'ENG1')`, String(fplFixtureId));
    if (!r) return null;
    const usual = (team: number) => one<{ n: number; v: number }>("SELECT count(*) AS n, avg(CASE WHEN f.home_id = ?1 THEN x.home ELSE x.away END) AS v FROM fixtures f JOIN match_xg x ON x.fixture_id = f.id AND x.source = 'football-data-uk' WHERE f.season = ?2 AND f.competition_id = 'ENG1' AND (f.home_id = ?1 OR f.away_id = ?1)", team, r.season as string)!;
    const h = usual(r.home_id as number), a = usual(r.away_id as number);
    return { matchId: r.fixture_id as number, p: [r.ph, r.pd, r.pa] as Triple, lh: r.lh as number, la: r.la as number, detail: JSON.parse(r.detail as string) as PredictionDetail, usual: { home: h.n >= 5 ? h.v : null, away: a.n >= 5 ? a.v : null } };
  } catch {
    return null; // the player pages must keep working without the database
  }
}
export const competitionName = (id: string) => COMPETITION_BY_ID.get(id)?.name ?? id;
