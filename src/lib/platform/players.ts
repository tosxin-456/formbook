// Players from every league a connected source covers, put side by side without pretending the sources match.
import { getDb } from "./db.ts";
import { SOURCES } from "./registry.ts";
import { METRIC_BY_ID, METRICS, POSITION_NAMES, rate, type Compared, type MatchUp, type Period, type PlayerMap, type PlayerRow, type Position } from "./playerMetrics.ts";

interface Pool { stamp: string; rows: Map<string, PlayerRow[]>; periods: Period[]; byKey: Map<string, { row: PlayerRow; period: string }> }
let cached: Pool | null = null;

type R = Record<string, string | number | null>;
const name = (id: string) => SOURCES.find((s) => s.id === id)?.name ?? id;
/** When several providers list scorers for the same league, use the one that records most. */
const RICHNESS = ["fpl", "api-football", "football-data-org", "openligadb"];
const FULL_2015 = ["ENG1", "ESP1", "ITA1", "FRA1"];
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").replace(/ł/gi, "l").replace(/ß/g, "ss").toLowerCase();

function load(): Pool | null {
  const db = getDb();
  if (!db) return null;
  const all = (sql: string) => db.prepare(sql).all() as R[];
  const s = all("SELECT (SELECT count(*) FROM player_match) || '|' || COALESCE((SELECT max(updated_at) FROM player_totals), '') || '|' || COALESCE((SELECT max(updated_at) FROM player_stats), '') AS v")[0].v as string;
  if (cached?.stamp === s) return cached;

  const rows = new Map<string, PlayerRow[]>();
  const add = (period: string, r: PlayerRow) => { const l = rows.get(period); if (l) l.push(r); else rows.set(period, [r]); };
  const base = (r: R, provider: string): Omit<PlayerRow, "stats" | "minutes" | "appearances" | "href"> => ({
    key: `${r.pid}~${r.comp}~${r.season}`, name: r.name as string, team: (r.team as string) ?? "Team not recorded", crest: r.crest as string | null, photo: r.photo as string | null,
    comp: r.comp as string, league: r.league as string, country: r.country as string, season: r.season as string, provider, providerName: name(provider), position: r.position as Position | null,
  });

  // This season, from whatever is connected.
  for (const r of all(`SELECT p.id AS pid, p.source_ref AS ref, p.name, p.photo_url AS photo, p.position, t.display_name AS team, t.crest_url AS crest, 'ENG1' AS comp, c.name AS league, c.country, s.season, s.minutes, s.goals, s.assists, s.xg, s.xa, s.saves
      FROM player_stats s JOIN players p ON p.id = s.player_id JOIN competitions c ON c.id = 'ENG1' LEFT JOIN teams t ON t.id = p.team_id WHERE p.source = 'fpl' AND s.minutes > 0 AND s.season = (SELECT max(season) FROM player_stats)`)) {
    add("now", { ...base(r, "fpl"), href: `/players/${r.ref}`, appearances: null, minutes: r.minutes as number, stats: { goals: r.goals as number, assists: r.assists as number, xg: r.xg as number, xa: r.xa as number, saves: r.position === "GKP" ? (r.saves as number) : null } });
  }
  const totals = all(`SELECT p.id AS pid, p.source, p.name, p.photo_url AS photo, p.position, t.display_name AS team, t.crest_url AS crest, x.competition_id AS comp, c.name AS league, c.country, x.season, x.appearances, x.minutes, x.goals, x.penalties, x.assists, x.shots, x.key_passes, x.tackles, x.interceptions
      FROM player_totals x JOIN players p ON p.id = x.player_id JOIN competitions c ON c.id = x.competition_id LEFT JOIN teams t ON t.id = x.team_id WHERE x.season = (SELECT max(season) FROM player_totals)`);
  const chosen = new Map<string, string>(rows.has("now") ? [["ENG1", "fpl"]] : []);
  for (const r of totals) { const c = r.comp as string, now = chosen.get(c); if (!now || RICHNESS.indexOf(r.source as string) < RICHNESS.indexOf(now)) chosen.set(c, r.source as string); }
  for (const r of totals) {
    if (chosen.get(r.comp as string) !== r.source) continue;
    const n = (k: string) => r[k] as number | null;
    add("now", { ...base(r, r.source as string), href: null, appearances: n("appearances"), minutes: n("minutes"), stats: { goals: n("goals"), npGoals: n("goals") != null && n("penalties") != null ? n("goals")! - n("penalties")! : null, assists: n("assists"), shots: n("shots"), keyPasses: n("key_passes"), tackles: n("tackles"), interceptions: n("interceptions") } });
  }

  // Event data: every figure counted the same way, whatever the league.
  for (const r of all(`SELECT p.id AS pid, p.name, NULL AS photo, f.competition_id AS comp, c.name AS league, c.country, f.season, t.display_name AS team, t.crest_url AS crest, m.*
      FROM (SELECT x.player_id, g.competition_id AS mc, g.season AS ms, count(*) AS n, sum(x.minutes) AS mins, sum(goals) AS goals, sum(penalties) AS pens, sum(shots) AS shots, sum(xg) AS xg, sum(np_xg) AS npxg, sum(assists) AS assists, sum(xa) AS xa, sum(key_passes) AS kp,
          sum(passes) AS passes, sum(passes_completed) AS done, sum(box_entries) AS box, sum(dribbles) AS dribbles, sum(tackles) AS tackles, sum(interceptions) AS ints, sum(pressures) AS press, max(x.fixture_id) AS lastfx,
          max(CASE position WHEN 'GKP' THEN 1 ELSE 0 END) AS gk, sum(CASE position WHEN 'DEF' THEN x.minutes ELSE 0 END) AS dm, sum(CASE position WHEN 'MID' THEN x.minutes ELSE 0 END) AS mm, sum(CASE position WHEN 'FWD' THEN x.minutes ELSE 0 END) AS fm
        FROM player_match x JOIN fixtures g ON g.id = x.fixture_id GROUP BY x.player_id, g.competition_id, g.season) m
      JOIN players p ON p.id = m.player_id JOIN player_match l ON l.player_id = m.player_id AND l.fixture_id = m.lastfx JOIN fixtures f ON f.id = m.lastfx JOIN competitions c ON c.id = m.mc JOIN teams t ON t.id = l.team_id`)) {
    const n = (k: string) => r[k] as number;
    const position: Position = n("gk") ? "GKP" : n("dm") >= n("mm") && n("dm") >= n("fm") ? "DEF" : n("mm") >= n("fm") ? "MID" : "FWD";
    const comp = r.comp as string, period = r.season === "2015-16" && FULL_2015.includes(comp) ? "2015-16" : `${comp}|${r.season}`;
    add(period, { ...base({ ...r, position }, "statsbomb"), href: null, appearances: n("n"), minutes: Math.round(n("mins")), stats: { goals: n("goals"), npGoals: n("goals") - n("pens"), xg: n("xg"), npXg: n("npxg"), assists: n("assists"), xa: n("xa"), shots: n("shots"), keyPasses: n("kp"), passes: n("passes"), passesCompleted: n("done"), boxEntries: n("box"), dribbles: n("dribbles"), tackles: n("tackles"), interceptions: n("ints"), pressures: n("press") } });
  }

  const label = (id: string, r: PlayerRow): [string, string, number] =>
    id === "now" ? [`This season (${r.season})`, "Each league comes from a different provider, so some columns are blank for some leagues.", 450]
      : id === "2015-16" ? ["2015-16, four big leagues", "Every match counted the same way by StatsBomb. The fairest comparison across leagues, but not a recent one.", 450]
        : r.country === "International" ? [`${r.league} ${r.season}`, "Players from many leagues in one tournament, counted the same way. Few matches each, so expect noise.", 180]
          : [`${r.league} ${r.season}, selected matches`, "StatsBomb only published one club's matches from this season, so opponents have a game or two each.", 450];
  const order = (id: string) => (id === "now" ? 0 : id === "2015-16" ? 1 : id.startsWith("SB-") ? 2 : 3);
  const periods = [...rows].map(([id, l]): Period => {
    const [text, note, minMinutes] = label(id, l[0]), leagues = new Map<string, Period["leagues"][number]>();
    for (const r of l) { const x = leagues.get(r.comp) ?? { id: r.comp, name: r.league, country: r.country, players: 0 }; x.players++; leagues.set(r.comp, x); }
    return { id, label: text, note, minMinutes, leagues: [...leagues.values()].sort((a, b) => b.players - a.players) };
  }).sort((a, b) => order(a.id) - order(b.id) || b.label.slice(-4).localeCompare(a.label.slice(-4)));
  cached = { stamp: s, rows, periods, byKey: new Map([...rows].flatMap(([period, l]) => l.map((row) => [row.key, { row, period }] as const))) };
  return cached;
}

export interface PlayerFilter { period?: string; league?: string; position?: string; q?: string; sort?: string; mode?: "rate" | "total" }
export interface PlayerList { periods: Period[]; period: string; rows: PlayerRow[]; total: number; hidden: number; elsewhere: { id: string; label: string; players: number }[] }

export function listPlayers(f: PlayerFilter, limit = 40): PlayerList | null {
  const pool = load();
  if (!pool?.periods.length) return null;
  const period = pool.periods.find((p) => p.id === f.period) ?? pool.periods[0], metric = METRIC_BY_ID.get(f.sort ?? "goals") ?? METRICS[0], words = fold(f.q ?? "").split(/\s+/).filter(Boolean);
  const fits = pool.rows.get(period.id)!.filter((r) => (!f.league || r.comp === f.league) && (!f.position || r.position === f.position) && words.every((w) => fold(`${r.name} ${r.team}`).includes(w)));
  const byRate = f.mode === "rate" || metric.per === "passes";
  // A rate from a few minutes means nothing, so short spells only show up when someone is searched for by name.
  const list = byRate && !words.length ? fits.filter((r) => (r.minutes ?? 0) >= period.minMinutes) : fits;
  // A name that isn't in this season may well be in another one, so say which.
  const elsewhere = list.length || !words.length ? [] : pool.periods.filter((p) => p.id !== period.id).map((p) => ({ id: p.id, label: p.label, players: pool.rows.get(p.id)!.filter((r) => words.every((w) => fold(`${r.name} ${r.team}`).includes(w))).length })).filter((p) => p.players > 0);
  const value = (r: PlayerRow) => (byRate ? rate(r, metric) : r.stats[metric.stat]) ?? -1;
  return { periods: pool.periods, period: period.id, total: list.length, hidden: fits.length - list.length, elsewhere, rows: [...list].sort((a, b) => value(b) - value(a) || (b.minutes ?? 0) - (a.minutes ?? 0)).slice(0, limit) };
}

/** Each player with where their rates rank among players of the same position, counted by the same provider. */
export function comparePlayers(keys: string[]): Compared[] {
  const pool = load();
  if (!pool) return [];
  return keys.map((k) => pool.byKey.get(k)).filter((x) => !!x).map(({ row, period }) => {
    const info = pool.periods.find((p) => p.id === period)!;
    // Lists of leading scorers leave out everyone else, so a rank within them would flatter nobody and mislead everybody.
    const whole = row.provider === "fpl" || row.provider === "statsbomb";
    const peers = whole && row.position && (row.minutes ?? 0) >= info.minMinutes ? pool.rows.get(period)!.filter((r) => r.provider === row.provider && r.position === row.position && (r.minutes ?? 0) >= info.minMinutes) : [];
    const percentiles: Record<string, number> = {};
    if (peers.length >= 20) for (const m of METRICS) {
      const mine = rate(row, m);
      if (mine == null) continue;
      const others = peers.map((r) => rate(r, m)).filter((v): v is number => v != null);
      percentiles[m.id] = Math.min(99, Math.round((100 * (others.filter((v) => v < mine).length + others.filter((v) => v === mine).length / 2)) / others.length));
    }
    const where = row.provider === "fpl" ? "the Premier League this season" : info.label;
    return { row, period, percentiles, basis: peers.length >= 20 && row.position ? `${peers.length} ${POSITION_NAMES[row.position].toLowerCase()}s in ${where} with ${info.minMinutes}+ minutes` : null };
  });
}

/** Everyone in a period on two measures. Needs minutes, so leagues that only list scorers are left out and counted. */
export function mapPlayers(f: PlayerFilter & { x?: string; y?: string }): PlayerMap | null {
  const pool = load(), x = METRIC_BY_ID.get(f.x ?? ""), y = METRIC_BY_ID.get(f.y ?? "");
  if (!pool?.periods.length || !x || !y) return null;
  const period = pool.periods.find((p) => p.id === f.period) ?? pool.periods[0];
  const rows = pool.rows.get(period.id)!.filter((r) => (!f.league || r.comp === f.league) && (!f.position || r.position === f.position));
  const points = rows.flatMap((r) => { const a = rate(r, x), b = rate(r, y); return (r.minutes ?? 0) >= period.minMinutes && a != null && b != null ? [{ key: r.key, name: r.name, team: r.team, league: r.league, position: r.position, x: a, y: b }] : []; });
  return { period: period.id, points, leftOut: rows.length - points.length, minMinutes: period.minMinutes };
}

/** Ready-made comparisons, worked out from the data so they're never out of date. */
export function matchUps(): MatchUp[] {
  const pool = load();
  if (!pool) return [];
  const out: MatchUp[] = [];
  const add = (label: string, rows: (PlayerRow | undefined)[]) => { const l = rows.filter((r): r is PlayerRow => !!r); if (l.length > 1) out.push({ label, players: l.map((r) => ({ key: r.key, name: r.name, photo: r.photo, crest: r.crest, team: r.team, league: r.league })) }); };
  const top = (period: string, id: string, n: number, keep: (r: PlayerRow) => boolean = () => true) => {
    const min = pool.periods.find((p) => p.id === period)?.minMinutes ?? 0, m = METRIC_BY_ID.get(id)!;
    return (pool.rows.get(period) ?? []).filter((r) => (r.minutes ?? 0) >= min && keep(r)).sort((a, b) => (b.stats[m.stat] ?? -1) - (a.stats[m.stat] ?? -1)).slice(0, n);
  };
  add("Premier League top scorers", top("now", "goals", 2));
  add("This season's creators", top("now", "xa", 3));
  const old = pool.rows.get("2015-16") ?? [];
  add("Messi or Ronaldo?", [old.find((r) => r.name === "Lionel Messi"), old.find((r) => r.name === "Cristiano Ronaldo")]);
  add("Top scorer in each big league", FULL_2015.map((c) => top("2015-16", "goals", 1, (r) => r.comp === c)[0]));
  const cup = pool.periods.find((p) => p.id.startsWith("SB-WC"));
  if (cup) add(`${cup.label.replace("FIFA ", "")} top scorers`, top(cup.id, "goals", 2));
  add("Best ball winners", FULL_2015.slice(0, 3).map((c) => top("2015-16", "tackles", 1, (r) => r.comp === c)[0]));
  return out;
}
