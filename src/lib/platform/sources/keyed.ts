// Providers that need an account. Neither has been exercised with a real key yet: see docs/ARCHITECTURE.md.
import { transaction } from "../db.ts";
import { fetchText } from "../http.ts";
import { positionGroup, seasonStartYear, splitSeason } from "../normalise.ts";
import { COMPETITIONS, type Competition } from "../registry.ts";
import type { Run, Store } from "../store.ts";

const today = () => new Date().toISOString().slice(0, 10);
const TOP = ["ENG1", "ESP1", "GER1", "ITA1", "FRA1"];
const top = () => TOP.map((id) => COMPETITIONS.find((c) => c.id === id)!);

function pairing(store: Store, comp: Competition, homeId: number, awayId: number): number | undefined {
  return (store.db.prepare("SELECT id FROM fixtures WHERE competition_id = ? AND home_id = ? AND away_id = ? AND status = 'scheduled' ORDER BY date LIMIT 1").get(comp.id, homeId, awayId) as { id: number } | undefined)?.id;
}

interface ApiBody<T> { errors: unknown; response: T[] }

export async function syncApiFootball(store: Store, run: Run): Promise<void> {
  const headers = { "x-apisports-key": process.env.API_FOOTBALL_KEY! };
  const season = splitSeason(today()), year = seasonStartYear(today());
  // This API answers 200 with an "errors" object when a plan doesn't cover the request.
  const get = async <T>(path: string): Promise<T[]> => {
    const body = JSON.parse(await fetchText(store.db, run.source, `https://v3.football.api-sports.io/${path}`, { headers, gapMs: 6500, attempts: 2 })) as ApiBody<T>;
    const errs = Object.values((body.errors as Record<string, string>) ?? {});
    if (errs.length) throw new Error(`API-Football: ${errs.join("; ")}`);
    return body.response;
  };
  for (const c of top()) {
    const games = await get<{ fixture: { id: number; date: string; venue?: { name?: string }; status: { short: string } }; teams: { home: { name: string; logo: string }; away: { name: string; logo: string } }; score: { fulltime: { home: number | null; away: number | null }; halftime: { home: number | null; away: number | null } } }>(`fixtures?league=${c.apiFootball}&season=${year}`);
    const ids = store.resolveTeams(run, c.id, season, games.flatMap((g) => [g.teams.home.name, g.teams.away.name]));
    transaction(store.db, () => {
      for (const g of games) {
        const homeId = ids.get(g.teams.home.name), awayId = ids.get(g.teams.away.name);
        if (!homeId || !awayId) { run.rejected++; continue; }
        const done = g.fixture.status.short === "FT", iso = new Date(g.fixture.date).toISOString();
        store.upsertFixture(run, { competitionId: c.id, season, date: iso.slice(0, 10), kickoff: iso, homeId, awayId, ref: String(g.fixture.id), venue: g.fixture.venue?.name ?? null,
          hg: done ? g.score.fulltime.home : null, ag: done ? g.score.fulltime.away : null, hthg: done ? g.score.halftime.home : null, htag: done ? g.score.halftime.away : null });
        store.setCrest(homeId, g.teams.home.logo); store.setCrest(awayId, g.teams.away.logo);
      }
    });
    const out = await get<{ player: { id: number; name: string; type: string; reason: string; photo: string }; team: { name: string } }>(`injuries?league=${c.apiFootball}&season=${year}&date=${today()}`);
    const now = new Date().toISOString();
    transaction(store.db, () => {
      for (const i of out) {
        const teamId = ids.get(i.team.name);
        if (!teamId) continue;
        const { id } = store.db.prepare("INSERT INTO players (source, source_ref, name, team_id, photo_url) VALUES ('api-football', ?, ?, ?, ?) ON CONFLICT(source, source_ref) DO UPDATE SET team_id = excluded.team_id RETURNING id").get(String(i.player.id), i.player.name, teamId, i.player.photo) as { id: number };
        store.db.prepare("INSERT OR REPLACE INTO availability VALUES (?, ?, ?, NULL, ?)").run(id, now, /suspen|card/i.test(i.player.reason) ? "s" : "i", i.player.reason);
      }
    });
    run.log("info", `${c.name}: ${games.length} fixtures, ${out.length} absences`);

    // Leading scorers and creators: two requests a league. Whole squads would take about 30, more than the free allowance.
    try {
      const seen = new Set<number>();
      for (const list of ["topscorers", "topassists"]) {
        const rows = await get<{ player: { id: number; name: string; photo?: string }; statistics: { team: { name: string }; games: { appearences: number | null; minutes: number | null; position: string | null }; shots: { total: number | null }; goals: { total: number | null; assists: number | null }; passes: { key: number | null }; tackles: { total: number | null; interceptions: number | null }; penalty: { scored: number | null } }[] }>(`players/${list}?league=${c.apiFootball}&season=${year}`);
        transaction(store.db, () => {
          for (const { player: p, statistics: [x] } of rows) {
            if (!x || seen.has(p.id)) continue;
            seen.add(p.id);
            const team = ids.get(x.team.name) ?? null;
            store.playerTotals(store.player(run.source, String(p.id), p.name, team, positionGroup(x.games.position), p.photo ?? null), c.id, season, team, { appearances: x.games.appearences, minutes: x.games.minutes, goals: x.goals.total, assists: x.goals.assists, penalties: x.penalty.scored, shots: x.shots.total, keyPasses: x.passes.key, tackles: x.tackles.total, interceptions: x.tackles.interceptions });
          }
        });
      }
      run.log("info", `${c.name}: ${seen.size} leading players`);
    } catch (err) {
      run.log("warn", `${c.name} players: ${err instanceof Error ? err.message : err}`);
    }
  }
}

interface ApiTotals { team: { id: number; name: string }; league: { id: number }; games: { minutes: number | null; lineups: number | null; position: string | null }; goals: { total: number | null; conceded: number | null; assists: number | null; saves: number | null }; passes: { total: number | null; key: number | null }; tackles: { total: number | null }; dribbles: { attempts: number | null; success: number | null }; fouls: { committed: number | null } }
/** A figure the provider leaves empty is left out, never written as nought. */
export function apiTotals(x: ApiTotals): Record<string, number> {
  const all: Record<string, number | null> = { goals: x.goals.total, assists: x.goals.assists, key_passes: x.passes.key, passes: x.passes.total, tackles: x.tackles.total, takeons: x.dribbles.attempts, takeons_won: x.dribbles.success, fouls: x.fouls.committed, ...(x.games.position === "Goalkeeper" ? { saves: x.goals.saves, conceded: x.goals.conceded } : {}) };
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, number] => e[1] != null));
}

/**
 * Season totals for whole squads, club by club. Each run stops before the day's allowance is spent and the next one carries on
 * with the clubs still missing. API_FOOTBALL_SEASON picks the season, because free plans don't cover them all.
 */
export async function syncApiSquads(store: Store, run: Run): Promise<void> {
  const year = Number(process.env.API_FOOTBALL_SEASON) || seasonStartYear(today()), season = splitSeason(`${year}-10-01`), headers = { "x-apisports-key": process.env.API_FOOTBALL_KEY! };
  let left = Number(process.env.API_FOOTBALL_BUDGET) || 80;
  const get = async <T>(path: string): Promise<{ rows: T[]; pages: number }> => {
    left--;
    const body = JSON.parse(await fetchText(store.db, run.source, `https://v3.football.api-sports.io/${path}`, { headers, gapMs: 6500, attempts: 1 })) as ApiBody<T> & { paging?: { total: number } }, errs = Object.values((body.errors as Record<string, string>) ?? {});
    if (errs.length) throw new Error(`API-Football: ${errs.join("; ")}`);
    return { rows: body.response, pages: body.paging?.total ?? 1 };
  };
  const fresh = new Set((store.db.prepare("SELECT DISTINCT competition_id || team_id AS k FROM player_season WHERE source = ? AND season = ? AND updated_at > ?").all(run.source, season, new Date(Date.now() - 7 * 86_400_000).toISOString()) as { k: string }[]).map((r) => r.k));
  for (const c of top()) {
    if (left < 5) break;
    const teams = (await get<{ team: { id: number; name: string } }>(`teams?league=${c.apiFootball}&season=${year}`)).rows, ids = store.resolveTeams(run, c.id, season, teams.map((t) => t.team.name));
    let done = 0;
    for (const { team } of teams) {
      const teamId = ids.get(team.name);
      if (!teamId || fresh.has(c.id + teamId)) continue;
      const got: { player: { id: number; name: string; nationality: string | null; photo: string | null; birth: { date: string | null } }; statistics: ApiTotals[] }[] = [];
      // A club is saved only when all of its pages arrived, so half a squad never looks complete.
      for (let page = 1, pages = 1; page <= pages; page++) { if (left < 1) { run.log("info", `Stopped at ${team.name}: today's requests are used up. Run it again tomorrow.`); return; } const r = await get<(typeof got)[number]>(`players?team=${team.id}&league=${c.apiFootball}&season=${year}&page=${page}`); got.push(...r.rows); pages = r.pages; }
      const now = new Date().toISOString();
      transaction(store.db, () => {
        for (const { player: p, statistics } of got) {
          run.read++;
          const x = statistics.find((s) => s.league.id === c.apiFootball && s.team.id === team.id);
          if (!x?.games.minutes) continue;
          const line = positionGroup(x.games.position), id = store.player(run.source, String(p.id), p.name, teamId, line, p.photo);
          store.db.prepare("UPDATE players SET nation = ?, born = ? WHERE id = ?").run(p.nationality, p.birth.date, id);
          store.db.prepare("INSERT OR REPLACE INTO player_season VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, c.id, season, teamId, run.source, line, x.games.minutes, x.games.lineups, JSON.stringify(apiTotals(x)), now);
          run.inserted++;
        }
      });
      done++;
    }
    run.log("info", `${c.name} ${season}: ${done} squads`);
  }
}

export async function syncOddsApi(store: Store, run: Run): Promise<void> {
  const season = splitSeason(today());
  for (const c of top()) {
    const events = JSON.parse(await fetchText(store.db, run.source, `https://api.the-odds-api.com/v4/sports/${c.oddsApi}/odds?regions=uk&markets=h2h,totals&oddsFormat=decimal&apiKey=${process.env.THE_ODDS_API_KEY}`, { attempts: 2 })) as {
      home_team: string; away_team: string; bookmakers: { key: string; markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[];
    }[];
    const ids = store.resolveTeams(run, c.id, season, events.flatMap((e) => [e.home_team, e.away_team]));
    const now = new Date().toISOString();
    // The capture time is part of the phase, so every sync adds a snapshot and price movement stays visible.
    const put = store.db.prepare("INSERT OR REPLACE INTO odds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    transaction(store.db, () => {
      for (const e of events) {
        run.read++;
        const h = ids.get(e.home_team), a = ids.get(e.away_team), fx = h && a ? pairing(store, c, h, a) : undefined;
        if (!fx) { run.rejected++; continue; }
        for (const b of e.bookmakers) for (const m of b.markets) {
          const price = (n: string) => m.outcomes.find((o) => o.name === n)?.price;
          if (m.key === "h2h" && price(e.home_team) && price(e.away_team)) put.run(fx, run.source, b.key, `snap:${now}`, "1x2", price(e.home_team)!, price("Draw") ?? null, price(e.away_team)!, now);
          if (m.key === "totals" && m.outcomes[0]?.point === 2.5 && price("Over") && price("Under")) put.run(fx, run.source, b.key, `snap:${now}`, "ou2.5", price("Over")!, null, price("Under")!, now);
          run.inserted++;
        }
      }
    });
  }
}
