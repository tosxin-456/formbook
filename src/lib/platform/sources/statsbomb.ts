import { transaction } from "../db.ts";
import { fetchText, pool } from "../http.ts";
import { positionGroup } from "../normalise.ts";
import { COMPETITIONS } from "../registry.ts";
import { countDetail, FIELDS, mainRole, type DetailEvent } from "../scoring/events.ts";
import type { Role } from "../squadRoles.ts";
import type { Run, Store } from "../store.ts";

const BASE = "https://raw.githubusercontent.com/statsbomb/open-data/master/data";

/** Import order: recent men's tournaments and the league seasons we also hold results for. */
const PLAN: { comp: number; season: number; id: string; name: string; label: string; league?: string }[] = [
  { comp: 55, season: 282, id: "SB-EURO", name: "UEFA Euro", label: "2024" },
  { comp: 9, season: 281, id: "GER1", name: "Bundesliga", label: "2023-24", league: "GER1" },
  { comp: 43, season: 106, id: "SB-WC", name: "FIFA World Cup", label: "2022" },
  { comp: 223, season: 282, id: "SB-COPA", name: "Copa América", label: "2024" },
  { comp: 1267, season: 107, id: "SB-AFCON", name: "Africa Cup of Nations", label: "2023" },
  { comp: 7, season: 235, id: "FRA1", name: "Ligue 1", label: "2022-23", league: "FRA1" },
  // The one season with event data for almost every match in four big leagues: the fairest like-for-like comparison of players there is.
  { comp: 2, season: 27, id: "ENG1", name: "Premier League", label: "2015-16", league: "ENG1" },
  { comp: 11, season: 27, id: "ESP1", name: "La Liga", label: "2015-16", league: "ESP1" },
  { comp: 12, season: 27, id: "ITA1", name: "Serie A", label: "2015-16", league: "ITA1" },
  { comp: 7, season: 27, id: "FRA1", name: "Ligue 1", label: "2015-16", league: "FRA1" },
  { comp: 9, season: 27, id: "GER1", name: "Bundesliga", label: "2015-16", league: "GER1" },
  // Earlier tournaments, so a player's form can be followed from one to the next.
  { comp: 55, season: 43, id: "SB-EURO", name: "UEFA Euro", label: "2020" },
  { comp: 43, season: 3, id: "SB-WC", name: "FIFA World Cup", label: "2018" },
];

interface SbMatch {
  match_id: number; match_date: string; kick_off?: string;
  home_team: { home_team_name: string }; away_team: { away_team_name: string };
  home_score: number; away_score: number; stadium?: { name: string }; referee?: { name: string };
}
export interface SbEvent {
  id?: string;
  type: { name: string }; team: { name: string }; possession_team: { name: string }; possession: number; minute: number; period: number;
  location?: [number, number]; player?: { id: number; name: string };
  shot?: { statsbomb_xg: number; outcome: { name: string }; type: { name: string }; body_part?: { name: string }; key_pass_id?: string };
  pass?: { outcome?: { name: string }; end_location: [number, number]; goal_assist?: boolean; shot_assist?: boolean };
  dribble?: { outcome?: { name: string } };
  carry?: { end_location: [number, number] };
  duel?: { type?: { name: string } };
}
interface SbLineup { team_name: string; lineup: { country?: { name: string }; player_id: number; player_name: string; player_nickname: string | null; jersey_number: number; positions: { position: string; from: string; to: string | null; start_reason: string }[] }[] }

const inBox = (p: [number, number]) => p[0] >= 102 && p[1] >= 18 && p[1] <= 62;

export interface PlayerLine { goals: number; penalties: number; shots: number; xg: number; npXg: number; assists: number; xa: number; keyPasses: number; passes: number; completed: number; boxEntries: number; dribbles: number; tackles: number; interceptions: number; pressures: number }

const clock = (t: string) => { const [m, s] = t.split(":").map(Number); return m + s / 60; };
/** Time on the pitch, from the spells listed for each player. An open spell lasts to the final whistle. */
export function minutesPlayed(spells: { from: string; to: string | null }[], end: number): number {
  // Listed spells can overlap after a change of shape, so count covered time rather than adding them up.
  let total = 0, until = 0;
  for (const [from, to] of spells.map((p) => [clock(p.from), Math.min(end, p.to ? clock(p.to) : end)]).sort((a, b) => a[0] - b[0])) {
    if (to > until) { total += to - Math.max(from, until); until = to; }
  }
  return total;
}

/** Turns raw events into the shot list and one row of team totals per side. Pure, so it can be tested. */
export function summariseEvents(events: SbEvent[]) {
  const blank = () => ({ passes: 0, completed: 0, finalThird: 0, boxEntries: 0, sequences: new Set<number>(), pressures: 0, highPressures: 0, tackles: 0, interceptions: 0, setPieceXg: 0, openPlayXg: 0 });
  const teams = new Map<string, ReturnType<typeof blank>>();
  const at = (t: string) => { if (!teams.has(t)) teams.set(t, blank()); return teams.get(t)!; };
  const shots: { team: string; player: string; minute: number; x: number; y: number; xg: number; outcome: string; play: string; body: string | null }[] = [];
  const players = new Map<number, PlayerLine>();
  const line = (id: number) => { let p = players.get(id); if (!p) players.set(id, (p = { goals: 0, penalties: 0, shots: 0, xg: 0, npXg: 0, assists: 0, xa: 0, keyPasses: 0, passes: 0, completed: 0, boxEntries: 0, dribbles: 0, tackles: 0, interceptions: 0, pressures: 0 })); return p; };
  const passer = new Map<string, number>();
  for (const e of events) if (e.type.name === "Pass" && e.id && e.player) passer.set(e.id, e.player.id);
  let end = 90;
  for (const e of events) {
    if (e.period === 5) continue; // penalty shoot-out
    if (e.minute > end) end = e.minute;
    if (e.player) countPlayer(e, line(e.player.id), (id) => { const who = passer.get(id); return who ? line(who) : undefined; });
    const s = at(e.team.name);
    at(e.possession_team.name).sequences.add(e.possession);
    const from = e.location;
    if (e.type.name === "Shot" && e.shot && from) {
      shots.push({ team: e.team.name, player: e.player?.name ?? "Unknown", minute: e.minute, x: from[0], y: from[1], xg: e.shot.statsbomb_xg, outcome: e.shot.outcome.name, play: e.shot.type.name, body: e.shot.body_part?.name ?? null });
      if (e.shot.type.name === "Open Play") s.openPlayXg += e.shot.statsbomb_xg; else s.setPieceXg += e.shot.statsbomb_xg;
    } else if (e.type.name === "Pass" && e.pass) {
      s.passes++;
      if (!e.pass.outcome) {
        s.completed++;
        if (e.pass.end_location[0] >= 80) s.finalThird++;
        if (from && !inBox(from) && inBox(e.pass.end_location)) s.boxEntries++;
      }
    } else if (e.type.name === "Carry" && e.carry && from) {
      if (!inBox(from) && inBox(e.carry.end_location)) s.boxEntries++;
    } else if (e.type.name === "Pressure") {
      s.pressures++;
      if (from && from[0] >= 80) s.highPressures++;
    } else if (e.type.name === "Interception") s.interceptions++;
    else if (e.type.name === "Duel" && e.duel?.type?.name === "Tackle") s.tackles++;
  }
  return { shots, teams, players, end };
}

function countPlayer(e: SbEvent, p: PlayerLine, by: (passId: string) => PlayerLine | undefined): void {
  switch (e.type.name) {
    case "Shot": {
      const s = e.shot;
      if (!s) return;
      const pen = s.type.name === "Penalty";
      p.shots++; p.xg += s.statsbomb_xg;
      if (!pen) p.npXg += s.statsbomb_xg;
      if (s.outcome.name === "Goal") { p.goals++; if (pen) p.penalties++; }
      const maker = s.key_pass_id ? by(s.key_pass_id) : undefined;
      if (maker) maker.xa += s.statsbomb_xg;
      return;
    }
    case "Pass": {
      const q = e.pass;
      if (!q) return;
      p.passes++;
      if (!q.outcome) { p.completed++; if (e.location && !inBox(e.location) && inBox(q.end_location)) p.boxEntries++; }
      if (q.goal_assist) p.assists++;
      if (q.goal_assist || q.shot_assist) p.keyPasses++;
      return;
    }
    case "Carry": if (e.location && e.carry && !inBox(e.location) && inBox(e.carry.end_location)) p.boxEntries++; return;
    case "Dribble": if (e.dribble?.outcome?.name === "Complete") p.dribbles++; return;
    case "Pressure": p.pressures++; return;
    case "Interception": p.interceptions++; return;
    case "Duel": if (e.duel?.type?.name === "Tackle") p.tackles++;
  }
}

/** Position names as StatsBomb writes them. Wing-backs count as full-backs and wide midfielders as wingers. */
export function eventRole(p: string | null): Role | null {
  if (!p) return null;
  const left = /^Left/.test(p);
  return p === "Goalkeeper" ? "GK" : /Center Back/.test(p) ? "CB" : /Back$/.test(p) ? (left ? "LB" : "RB") : /Defensive Midfield/.test(p) ? "DM" : /Attacking Midfield/.test(p) ? "AM" : /Center Midfield/.test(p) ? "CM" : /Center Forward/.test(p) ? "ST" : /Wing$|Midfield$/.test(p) ? (left ? "LW" : "RW") : null;
}

/** Writes the detailed counts for one match. Everyone who was on the pitch gets a row, including those who did nothing we count. */
function saveDetail(store: Store, source: string, fixture: number, teamId: (n: string) => number, events: SbEvent[], lineups: SbLineup[]): void {
  const { teams, end } = summariseEvents(events), detail = countDetail(events as DetailEvent[]), total = [...teams.values()].reduce((s, t) => s + t.passes, 0) || 1, now = new Date().toISOString();
  const conceded = new Map(lineups.map((l) => [l.team_name, events.filter((e) => e.period <= 4 && ((e.type.name === "Shot" && e.shot?.outcome.name === "Goal" && e.team.name !== l.team_name) || (e.type.name === "Own Goal Against" && e.team.name === l.team_name))).length]));
  const put = store.db.prepare(`INSERT OR REPLACE INTO player_event (fixture_id, player_id, team_id, source, role, started, minutes, own_share, imported_at, ${FIELDS.join(", ")}) VALUES (?,?,?,?,?,?,?,?,?,${FIELDS.map(() => "?").join(",")})`), nation = store.db.prepare("UPDATE players SET nation = ? WHERE id = ?");
  for (const l of lineups) for (const x of l.lineup) {
    const mins = minutesPlayed(x.positions, end);
    if (mins <= 0) continue;
    const team = teamId(l.team_name), pid = store.player(source, String(x.player_id), x.player_nickname ?? x.player_name, team, positionGroup(x.positions[0]?.position)), c = detail.get(x.player_id);
    if (x.country) nation.run(x.country.name, pid);
    if (c && mins >= 60 && conceded.get(l.team_name) === 0) c.clean_sheets = 1;
    const clean = !c && mins >= 60 && conceded.get(l.team_name) === 0 ? 1 : 0;
    put.run(fixture, pid, team, source, mainRole(x.positions, end, eventRole), x.positions[0]?.start_reason === "Starting XI" ? 1 : 0, mins, (teams.get(l.team_name)?.passes ?? 0) / total, now, ...FIELDS.map((f) => (c ? c[f] : f === "clean_sheets" ? clean : 0)));
  }
}

/** Fills in detailed counts for matches imported before those were kept. Picks up where it left off. */
export async function syncDetail(store: Store, run: Run, limit = 5000): Promise<void> {
  const { db } = store, todo = db.prepare("SELECT s.source_ref AS ref, s.fixture_id AS id, f.home_id AS h, f.away_id AS a FROM fixture_sources s JOIN fixtures f ON f.id = s.fixture_id WHERE s.source = 'statsbomb' AND EXISTS (SELECT 1 FROM player_match p WHERE p.fixture_id = s.fixture_id) AND NOT EXISTS (SELECT 1 FROM player_event e WHERE e.fixture_id = s.fixture_id) ORDER BY f.date DESC LIMIT ?").all(limit) as { ref: string; id: number; h: number; a: number }[];
  await pool(todo, 5, async (m) => {
    try {
      const [events, lineups] = await Promise.all(["events", "lineups"].map((k) => fetchText(db, run.source, `${BASE}/${k}/${m.ref}.json`, { gapMs: 60 }).then((t) => JSON.parse(t)))) as [SbEvent[], SbLineup[]];
      // The first "Starting XI" event belongs to the home side.
      const home = events.find((e) => e.type.name === "Starting XI")?.team.name;
      transaction(db, () => saveDetail(store, run.source, m.id, (n) => (n === home ? m.h : m.a), events, lineups));
      run.read++; run.updated++;
    } catch (err) { run.failed++; run.log("error", `match ${m.ref}: ${err instanceof Error ? err.message : err}`); }
  });
  run.log("info", `${run.updated} of ${todo.length} matches counted in detail`);
}

export async function syncStatsBomb(store: Store, run: Run, limit = 40): Promise<void> {
  const { db } = store;
  let left = limit;
  for (const p of PLAN) {
    if (left <= 0) break;
    const matches = JSON.parse(await fetchText(db, run.source, `${BASE}/matches/${p.comp}/${p.season}.json`)) as SbMatch[];
    const have = new Set((db.prepare("SELECT source_ref FROM fixture_sources s WHERE source = 'statsbomb' AND EXISTS (SELECT 1 FROM player_match p WHERE p.fixture_id = s.fixture_id)").all() as { source_ref: string }[]).map((r) => r.source_ref));
    const todo = matches.filter((m) => !have.has(String(m.match_id))).sort((a, b) => b.match_date.localeCompare(a.match_date)).slice(0, left);
    if (!todo.length) continue;
    left -= todo.length;

    const names = matches.flatMap((m) => [m.home_team.home_team_name, m.away_team.away_team_name]);
    let ids: Map<string, number>;
    if (p.league) ids = store.resolveTeams(run, p.league, p.label, names);
    else {
      db.prepare("INSERT OR IGNORE INTO competitions VALUES (?, ?, 'International', 0, 1)").run(p.id, p.name);
      ids = new Map([...new Set(names)].map((n) => [n, store.canonicalTeam("International", n, run.source)]));
    }

    await pool(todo, 4, async (m) => {
      const homeId = ids.get(m.home_team.home_team_name), awayId = ids.get(m.away_team.away_team_name);
      if (!homeId || !awayId) { run.rejected++; return; }
      try {
        const [events, lineups] = await Promise.all([
          fetchText(db, run.source, `${BASE}/events/${m.match_id}.json`).then((t) => JSON.parse(t) as SbEvent[]),
          fetchText(db, run.source, `${BASE}/lineups/${m.match_id}.json`).then((t) => JSON.parse(t) as SbLineup[]),
        ]);
        const { shots, teams, players, end } = summariseEvents(events);
        const teamId = (n: string) => (n === m.home_team.home_team_name ? homeId : awayId);
        const nick = new Map(lineups.flatMap((l) => l.lineup.map((x) => [x.player_name, x.player_nickname ?? x.player_name] as const)));
        transaction(db, () => {
          const id = store.upsertFixture(run, { competitionId: p.id, season: p.label, date: m.match_date, homeId, awayId, hg: m.home_score, ag: m.away_score, ref: String(m.match_id), venue: m.stadium?.name, referee: m.referee?.name });
          const total = [...teams.values()].reduce((s, t) => s + t.passes, 0) || 1;
          const xg = { [homeId]: 0, [awayId]: 0 } as Record<number, number>;
          shots.forEach((s, i) => {
            xg[teamId(s.team)] += s.xg;
            db.prepare("INSERT OR REPLACE INTO shots VALUES (?, 'statsbomb', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, i, teamId(s.team), nick.get(s.player) ?? s.player, s.minute, s.x, s.y, s.xg, s.outcome, s.play, s.body);
          });
          db.prepare("INSERT OR REPLACE INTO match_xg VALUES (?, 'statsbomb', 'statsbomb-event', ?, ?)").run(id, xg[homeId], xg[awayId]);
          saveDetail(store, run.source, id, teamId, events, lineups);
          for (const [name, t] of teams) {
            db.prepare("INSERT OR REPLACE INTO event_team_stats VALUES (?, 'statsbomb', ?, ?,?,?,?,?,?,?,?,?,?,?,?)").run(id, teamId(name), t.passes, t.completed, t.finalThird, t.boxEntries, t.passes / total, t.sequences.size, t.pressures, t.highPressures, t.tackles, t.interceptions, t.setPieceXg, t.openPlayXg);
          }
          for (const l of lineups) for (const x of l.lineup) {
            db.prepare("INSERT OR REPLACE INTO lineups VALUES (?, 'statsbomb', ?, ?, ?, ?, ?)").run(id, teamId(l.team_name), x.player_nickname ?? x.player_name, x.jersey_number, x.positions[0]?.position ?? null, x.positions[0]?.start_reason === "Starting XI" ? 1 : 0);
            const mins = minutesPlayed(x.positions, end), q = players.get(x.player_id);
            if (mins <= 0) continue;
            const team = teamId(l.team_name), group = positionGroup(x.positions[0]?.position), pid = store.player(run.source, String(x.player_id), x.player_nickname ?? x.player_name, team, group);
            db.prepare("INSERT OR REPLACE INTO player_match VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(id, pid, team, group, mins, ...(q ? [q.goals, q.penalties, q.shots, q.xg, q.npXg, q.assists, q.xa, q.keyPasses, q.passes, q.completed, q.boxEntries, q.dribbles, q.tackles, q.interceptions, q.pressures] : new Array<number>(15).fill(0)));
          }
        });
      } catch (err) {
        run.failed++;
        run.log("error", `match ${m.match_id}: ${err instanceof Error ? err.message : err}`);
      }
    });
    run.log("info", `${p.name} ${p.label}: ${todo.length} matches to import`);
  }
  if (left === limit) run.log("info", "Every planned StatsBomb match is already stored");
}

export const STATSBOMB_COMPETITIONS = PLAN.filter((p) => !COMPETITIONS.some((c) => c.id === p.id)).map((p) => p.id);
