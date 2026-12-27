// Sources that carry season schedules and results: openfootball, OpenLigaDB, football-data.org and FPL.
import { transaction } from "../db.ts";
import { fetchText } from "../http.ts";
import { syncEuropeanSeasons } from "./europe.ts";
import { positionGroup, seasonStartYear, splitSeason, zonedToUtc } from "../normalise.ts";
import { COMPETITIONS, type Competition } from "../registry.ts";
import type { Run, Store } from "../store.ts";

interface Listed { date: string; kickoff: string | null; home: string; away: string; hg: number | null; ag: number | null; hthg?: number | null; htag?: number | null; ref?: string; venue?: string | null; crests?: [string?, string?] }

const today = () => new Date().toISOString().slice(0, 10);
const thisYear = () => seasonStartYear(today());

function save(store: Store, run: Run, comp: Competition, list: Listed[]): Map<string, number> {
  const season = splitSeason(today());
  const ids = store.resolveTeams(run, comp.id, season, list.flatMap((m) => [m.home, m.away]));
  transaction(store.db, () => {
    for (const m of list) {
      const homeId = ids.get(m.home), awayId = ids.get(m.away);
      if (!homeId || !awayId || homeId === awayId) { run.rejected++; continue; }
      store.upsertFixture(run, { competitionId: comp.id, season, date: m.date, kickoff: m.kickoff, homeId, awayId, hg: m.hg, ag: m.ag, hthg: m.hthg, htag: m.htag, ref: m.ref, venue: m.venue });
      if (m.crests?.[0]) store.setCrest(homeId, m.crests[0]);
      if (m.crests?.[1]) store.setCrest(awayId, m.crests[1]);
    }
  });
  run.log("info", `${comp.name}: ${list.length} fixtures, ${ids.size} teams matched`);
  return ids;
}

/** One competition failing shouldn't lose the rest. */
async function each(run: Run, comps: Competition[], fn: (c: Competition) => Promise<void>): Promise<void> {
  let ok = 0;
  let last: unknown;
  for (const c of comps) {
    try { await fn(c); ok++; } catch (err) {
      last = err; run.failed++;
      run.log("error", `${c.name}: ${err instanceof Error ? err.message : err}`);
    }
  }
  if (!ok && last) throw last;
}

export async function syncOpenfootball(store: Store, run: Run): Promise<void> {
  const y = thisYear(), season = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  await each(run, COMPETITIONS.filter((c) => c.openfootball), async (c) => {
    const raw = JSON.parse(await fetchText(store.db, run.source, `https://raw.githubusercontent.com/openfootball/football.json/master/${season}/${c.openfootball}.json`)) as
      { matches: { date: string; time?: string; team1: string; team2: string; score?: { ft?: [number, number]; ht?: [number, number] } }[] };
    save(store, run, c, raw.matches.map((m) => ({
      date: m.date, kickoff: m.time ? zonedToUtc(m.date, m.time, c.tz) : null, home: m.team1, away: m.team2,
      hg: m.score?.ft?.[0] ?? null, ag: m.score?.ft?.[1] ?? null, hthg: m.score?.ht?.[0], htag: m.score?.ht?.[1],
    })));
  });
  await syncEuropeanSeasons(store, run);
}

export interface LigaGoal { scoreTeam1: number | null; scoreTeam2: number | null; goalGetterID: number; goalGetterName: string | null; isPenalty: boolean | null; isOwnGoal: boolean | null }
/** Adds up each scorer's goals. Which side scored comes from the running score, which is recorded more reliably than the team id. */
export function countScorers(matches: { home: string; away: string; goals: LigaGoal[] }[]): { id: number; name: string; team: string; goals: number; penalties: number }[] {
  const out = new Map<number, { id: number; name: string; team: string; goals: number; penalties: number }>();
  for (const m of matches) {
    let home = 0;
    for (const g of [...m.goals].sort((a, b) => (a.scoreTeam1 ?? 0) + (a.scoreTeam2 ?? 0) - (b.scoreTeam1 ?? 0) - (b.scoreTeam2 ?? 0))) {
      const forHome = (g.scoreTeam1 ?? 0) > home;
      home = g.scoreTeam1 ?? home;
      if (g.isOwnGoal || !g.goalGetterID || !g.goalGetterName) continue;
      const p = out.get(g.goalGetterID) ?? { id: g.goalGetterID, name: g.goalGetterName.trim(), team: "", goals: 0, penalties: 0 };
      p.goals++; if (g.isPenalty) p.penalties++;
      p.team = forHome ? m.home : m.away;
      out.set(p.id, p);
    }
  }
  return [...out.values()];
}

export async function syncOpenLigaDb(store: Store, run: Run): Promise<void> {
  await each(run, COMPETITIONS.filter((c) => c.openligadb), async (c) => {
    const raw = JSON.parse(await fetchText(store.db, run.source, `https://api.openligadb.de/getmatchdata/${c.openligadb}/${thisYear()}`)) as {
      matchID: number; matchDateTimeUTC: string; matchIsFinished: boolean;
      team1: { teamName: string; teamIconUrl?: string }; team2: { teamName: string; teamIconUrl?: string };
      matchResults: { resultTypeID: number; pointsTeam1: number; pointsTeam2: number }[]; location?: { locationStadium?: string } | null;
      goals?: LigaGoal[];
    }[];
    const icon = (u?: string) => (u?.startsWith("https://") ? u : undefined);
    const ids = save(store, run, c, raw.map((m) => {
      const ft = m.matchIsFinished ? m.matchResults.find((r) => r.resultTypeID === 2) : undefined;
      const ht = m.matchIsFinished ? m.matchResults.find((r) => r.resultTypeID === 1) : undefined;
      return {
        date: m.matchDateTimeUTC.slice(0, 10), kickoff: new Date(m.matchDateTimeUTC).toISOString(), home: m.team1.teamName, away: m.team2.teamName, ref: String(m.matchID),
        hg: ft?.pointsTeam1 ?? null, ag: ft?.pointsTeam2 ?? null, hthg: ht?.pointsTeam1, htag: ht?.pointsTeam2,
        venue: m.location?.locationStadium || null, crests: [icon(m.team1.teamIconUrl), icon(m.team2.teamIconUrl)],
      };
    }));
    const scorers = countScorers(raw.map((m) => ({ home: m.team1.teamName, away: m.team2.teamName, goals: m.goals ?? [] })));
    transaction(store.db, () => {
      for (const p of scorers) { const team = ids.get(p.team) ?? null; store.playerTotals(store.player(run.source, String(p.id), p.name, team), c.id, splitSeason(today()), team, { goals: p.goals, penalties: p.penalties }); }
    });
    run.log("info", `${c.name}: ${scorers.length} goalscorers`);
  });
}

export async function syncFootballDataOrg(store: Store, run: Run): Promise<void> {
  const headers = { "X-Auth-Token": process.env.FOOTBALL_DATA_ORG_KEY! };
  await each(run, COMPETITIONS.filter((c) => c.footballDataOrg), async (c) => {
    const raw = JSON.parse(await fetchText(store.db, run.source, `https://api.football-data.org/v4/competitions/${c.footballDataOrg}/matches`, { headers, gapMs: 6500 })) as {
      matches: { id: number; utcDate: string; status: string; venue?: string; homeTeam: { name: string; crest?: string }; awayTeam: { name: string; crest?: string }; score: { fullTime: { home: number | null; away: number | null }; halfTime: { home: number | null; away: number | null } } }[];
    };
    const ids = save(store, run, c, raw.matches.filter((m) => m.homeTeam.name && m.awayTeam.name).map((m) => {
      const done = m.status === "FINISHED";
      return {
        date: m.utcDate.slice(0, 10), kickoff: new Date(m.utcDate).toISOString(), home: m.homeTeam.name, away: m.awayTeam.name, ref: String(m.id), venue: m.venue,
        hg: done ? m.score.fullTime.home : null, ag: done ? m.score.fullTime.away : null, hthg: done ? m.score.halfTime.home : null, htag: done ? m.score.halfTime.away : null,
        crests: [m.homeTeam.crest, m.awayTeam.crest],
      };
    }));
    const top = JSON.parse(await fetchText(store.db, run.source, `https://api.football-data.org/v4/competitions/${c.footballDataOrg}/scorers?limit=100`, { headers, gapMs: 6500 })) as {
      scorers: { player: { id: number; name: string; section?: string | null; position?: string | null }; team: { name: string }; playedMatches?: number | null; goals?: number | null; assists?: number | null; penalties?: number | null }[];
    };
    transaction(store.db, () => {
      for (const x of top.scorers) {
        const team = ids.get(x.team.name) ?? null;
        store.playerTotals(store.player(run.source, String(x.player.id), x.player.name, team, positionGroup(x.player.section ?? x.player.position)), c.id, splitSeason(today()), team, { appearances: x.playedMatches, goals: x.goals, assists: x.assists, penalties: x.penalties });
      }
    });
    run.log("info", `${c.name}: ${top.scorers.length} top scorers`);
  });
}

interface FplPlayer {
  id: number; code: number; web_name: string; first_name: string; second_name: string; team: number; element_type: number; status: string; news: string;
  chance_of_playing_next_round: number | null; minutes: number; starts: number; goals_scored: number; assists: number; expected_goals: string; expected_assists: string;
  clean_sheets: number; saves: number; yellow_cards: number; red_cards: number; form: string;
  tackles?: number; clearances_blocks_interceptions?: number; recoveries?: number; goals_conceded?: number; expected_goals_conceded?: string;
}

export async function syncFpl(store: Store, run: Run): Promise<void> {
  const base = "https://fantasy.premierleague.com/api";
  const comp = COMPETITIONS.find((c) => c.id === "ENG1")!;
  const boot = JSON.parse(await fetchText(store.db, run.source, `${base}/bootstrap-static/`)) as { teams: { id: number; name: string; code: number }[]; elements: FplPlayer[] };
  const games = JSON.parse(await fetchText(store.db, run.source, `${base}/fixtures/`)) as { id: number; kickoff_time: string | null; finished: boolean; team_h: number; team_a: number; team_h_score: number | null; team_a_score: number | null }[];
  const team = new Map(boot.teams.map((t) => [t.id, t]));
  const ids = save(store, run, comp, games.filter((g) => g.kickoff_time).map((g) => ({
    date: g.kickoff_time!.slice(0, 10), kickoff: new Date(g.kickoff_time!).toISOString(), home: team.get(g.team_h)!.name, away: team.get(g.team_a)!.name, ref: String(g.id),
    hg: g.finished ? g.team_h_score : null, ag: g.finished ? g.team_a_score : null,
  })));

  const now = new Date().toISOString(), season = splitSeason(today());
  const positions = ["", "GKP", "DEF", "MID", "FWD"];
  transaction(store.db, () => {
    for (const t of boot.teams) { const id = ids.get(t.name); if (id) store.setCrest(id, `https://resources.premierleague.com/premierleague/badges/70/t${t.code}.png`); }
    const player = store.db.prepare(`INSERT INTO players (source, source_ref, name, team_id, position, photo_url) VALUES ('fpl', ?, ?, ?, ?, ?)
      ON CONFLICT(source, source_ref) DO UPDATE SET name = excluded.name, team_id = excluded.team_id, position = excluded.position, photo_url = excluded.photo_url RETURNING id`);
    const stats = store.db.prepare("INSERT OR REPLACE INTO player_stats (player_id, season, minutes, starts, goals, assists, xg, xa, clean_sheets, saves, yellow, red, form, updated_at, tackles, cbi, recoveries, conceded, xgc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    const last = store.db.prepare("SELECT status, chance, reason FROM availability WHERE player_id = ? ORDER BY seen_at DESC LIMIT 1");
    const seen = store.db.prepare("INSERT OR REPLACE INTO availability VALUES (?, ?, ?, ?, ?)");
    for (const p of boot.elements) {
      const { id } = player.get(String(p.id), p.web_name, ids.get(team.get(p.team)?.name ?? "") ?? null, positions[p.element_type] ?? null, `https://resources.premierleague.com/premierleague25/photos/players/110x140/${p.code}.png`) as { id: number };
      stats.run(id, season, p.minutes, p.starts, p.goals_scored, p.assists, Number(p.expected_goals), Number(p.expected_assists), p.clean_sheets, p.saves, p.yellow_cards, p.red_cards, Number(p.form), now,
        p.tackles ?? null, p.clearances_blocks_interceptions ?? null, p.recoveries ?? null, p.goals_conceded ?? null, p.expected_goals_conceded == null ? null : Number(p.expected_goals_conceded));
      const prev = last.get(id) as { status: string; chance: number | null; reason: string | null } | undefined;
      if (!prev || prev.status !== p.status || prev.chance !== p.chance_of_playing_next_round || (prev.reason ?? "") !== p.news) seen.run(id, now, p.status, p.chance_of_playing_next_round, p.news || null);
    }
  });
  run.log("info", `${boot.elements.length} players, ${boot.elements.filter((p) => p.status !== "a").length} flagged as doubtful or out`);
}
