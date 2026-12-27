import type { Db } from "./db.ts";
import { COMPETITIONS, DEFAULT_PRIORITY, EUROPE, SOURCES } from "./registry.ts";
import { displayName, fold, matchTeam } from "./normalise.ts";

export interface FixtureInput {
  competitionId: string;
  season: string;
  date: string;
  kickoff?: string | null;
  homeId: number;
  awayId: number;
  hg?: number | null; ag?: number | null; hthg?: number | null; htag?: number | null;
  referee?: string | null; venue?: string | null;
  ref?: string | null;
  /** Cup matches: which round, and whether it went to extra time ("aet") or penalties ("pens 4-3"). */
  round?: string | null; ending?: string | null;
}

interface Known { id: number; date: string; status: string; hg: number | null; ag: number | null; resultSource: string | null; kickoffSource: string | null }

const DAY = 86_400_000;
const dayGap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** Counts and log lines for one sync job. */
export class Run {
  read = 0; inserted = 0; updated = 0; duplicates = 0; rejected = 0; failed = 0;
  readonly id: number;
  readonly source: string;
  private db: Db;
  constructor(db: Db, source: string, job: string) {
    this.db = db;
    this.source = source;
    const now = new Date().toISOString();
    this.id = Number(db.prepare("INSERT INTO sync_runs (source, job, started_at) VALUES (?, ?, ?)").run(source, job, now).lastInsertRowid);
    db.prepare("UPDATE sources SET last_attempt = ? WHERE id = ?").run(now, source);
  }
  log(level: "info" | "warn" | "error", message: string): void {
    this.db.prepare("INSERT INTO sync_log (run_id, at, level, message) VALUES (?, ?, ?, ?)").run(this.id, new Date().toISOString(), level, message);
    if (process.env.FORMBOOK_CLI) console.log(`[${this.source}] ${level === "info" ? "" : level + ": "}${message}`);
  }
  finish(error?: unknown): void {
    const now = new Date().toISOString();
    const status = error ? "failed" : this.failed > 0 ? "partial" : "ok";
    const message = error ? (error instanceof Error ? error.message : String(error)) : null;
    if (message) this.log("error", message);
    this.db.prepare("UPDATE sync_runs SET finished_at=?, status=?, read=?, inserted=?, updated=?, duplicates=?, rejected=?, failed=?, message=? WHERE id=?")
      .run(now, status, this.read, this.inserted, this.updated, this.duplicates, this.rejected, this.failed, message, this.id);
    this.db.prepare("UPDATE sources SET status = ?, note = ?, last_success = CASE WHEN ? = 'failed' THEN last_success ELSE ? END WHERE id = ?")
      .run(status, message, status, now, this.source);
  }
}

export interface PlayerTotals { appearances?: number | null; minutes?: number | null; goals?: number | null; penalties?: number | null; assists?: number | null; shots?: number | null; keyPasses?: number | null; tackles?: number | null; interceptions?: number | null }

export class Store {
  readonly db: Db;
  private teams = new Map<string, number>();
  private known = new Map<string, Known[]>();
  private loaded = new Set<string>();
  private rank = new Map<string, number>();
  private doubleRound = new Set([...COMPETITIONS.filter((c) => c.doubleRound), ...EUROPE].map((c) => c.id));

  constructor(db: Db) {
    this.db = db;
    seed(db);
    for (const r of db.prepare("SELECT field, source, rank FROM source_priority").all() as { field: string; source: string; rank: number }[]) this.rank.set(`${r.field}|${r.source}`, r.rank);
    for (const t of db.prepare("SELECT id, country, name FROM teams").all() as { id: number; country: string; name: string }[]) this.teams.set(`${t.country}|${t.name}`, t.id);
  }

  private rankOf(field: "result" | "kickoff", source: string | null): number {
    return source ? this.rank.get(`${field}|${source}`) ?? 99 : 100;
  }

  /** Creates the team if needed. Only for the source whose names are the canonical ones. */
  canonicalTeam(country: string, name: string, source: string): number {
    const key = `${country}|${name}`;
    let id = this.teams.get(key);
    if (id === undefined) {
      id = Number(this.db.prepare("INSERT INTO teams (country, name, display_name) VALUES (?, ?, ?)").run(country, name, displayName(name)).lastInsertRowid);
      this.teams.set(key, id);
      this.db.prepare("INSERT OR IGNORE INTO team_aliases VALUES (?, ?, ?, ?)").run(country, fold(name), id, source);
    }
    return id;
  }

  /**
   * Maps another provider's team names onto teams already seen in this competition and season.
   * A name that can't be placed with confidence is left out and logged.
   */
  resolveTeams(run: Run, competitionId: string, season: string, names: string[]): Map<string, number> {
    const country = COMPETITIONS.find((c) => c.id === competitionId)?.country ?? "";
    const pool = this.db.prepare(
      `SELECT DISTINCT t.id, t.name FROM fixtures f JOIN teams t ON t.id IN (f.home_id, f.away_id) WHERE f.competition_id = ? AND f.season = ?`
    ).all(competitionId, season) as { id: number; name: string }[];
    const inPool = new Set(pool.map((p) => p.id));
    const out = new Map<string, number>();
    const taken = new Set<number>();
    const lookup = this.db.prepare("SELECT team_id FROM team_aliases WHERE country = ? AND alias = ?");
    for (const name of new Set(names)) {
      const stored = lookup.get(country, fold(name)) as { team_id: number } | undefined;
      if (stored && inPool.has(stored.team_id)) { out.set(name, stored.team_id); taken.add(stored.team_id); }
    }
    for (const name of new Set(names)) {
      if (out.has(name)) continue;
      const hit = matchTeam(name, pool.filter((p) => !taken.has(p.id)));
      if (!hit) { run.log("warn", `${competitionId} ${season}: no confident match for team "${name}"`); continue; }
      out.set(name, hit.id);
      taken.add(hit.id);
      this.db.prepare("INSERT OR IGNORE INTO team_aliases VALUES (?, ?, ?, ?)").run(country, fold(name), hit.id, run.source);
    }
    return out;
  }

  private load(comp: string, season: string): void {
    const k = `${comp}|${season}`;
    if (this.loaded.has(k)) return;
    this.loaded.add(k);
    const rows = this.db.prepare("SELECT id, date, status, hg, ag, result_source, kickoff_source, home_id, away_id FROM fixtures WHERE competition_id = ? AND season = ?").all(comp, season) as Record<string, string | number | null>[];
    for (const r of rows) {
      const key = `${k}|${r.home_id}|${r.away_id}`;
      const list = this.known.get(key) ?? [];
      list.push({ id: r.id as number, date: r.date as string, status: r.status as string, hg: r.hg as number, ag: r.ag as number, resultSource: r.result_source as string, kickoffSource: r.kickoff_source as string });
      this.known.set(key, list);
    }
  }

  /** Inserts a fixture or merges it into the one already stored, whichever provider that came from. */
  upsertFixture(run: Run, f: FixtureInput): number {
    run.read++;
    this.load(f.competitionId, f.season);
    const key = `${f.competitionId}|${f.season}|${f.homeId}|${f.awayId}`;
    const list = this.known.get(key) ?? [];
    this.known.set(key, list);
    // Same pairing within three days is the same match. In a single round robin it's the same match whenever it's played.
    const hit = list.find((k) => dayGap(k.date, f.date) <= 3) ?? (this.doubleRound.has(f.competitionId) ? undefined : list[0]);
    const done = f.hg != null && f.ag != null;
    const now = new Date().toISOString();
    let id: number;

    if (!hit) {
      id = Number(this.db.prepare(`INSERT INTO fixtures (competition_id, season, date, kickoff, kickoff_source, home_id, away_id, status, hg, ag, hthg, htag, result_source, referee, venue)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(f.competitionId, f.season, f.date, f.kickoff ?? null, run.source, f.homeId, f.awayId, done ? "finished" : "scheduled",
        done ? f.hg! : null, done ? f.ag! : null, done ? f.hthg ?? null : null, done ? f.htag ?? null : null, done ? run.source : null, f.referee ?? null, f.venue ?? null).lastInsertRowid);
      list.push({ id, date: f.date, status: done ? "finished" : "scheduled", hg: f.hg ?? null, ag: f.ag ?? null, resultSource: done ? run.source : null, kickoffSource: run.source });
      run.inserted++;
    } else {
      id = hit.id;
      let changed = false;
      if (this.rankOf("kickoff", run.source) <= this.rankOf("kickoff", hit.kickoffSource) && (hit.date !== f.date || f.kickoff)) {
        const moved = hit.date !== f.date;
        this.db.prepare("UPDATE fixtures SET date = ?, kickoff = COALESCE(?, CASE WHEN ? THEN NULL ELSE kickoff END), kickoff_source = ? WHERE id = ?").run(f.date, f.kickoff ?? null, moved ? 1 : 0, run.source, id);
        hit.date = f.date; hit.kickoffSource = run.source;
        changed = moved;
      }
      if (done) {
        const better = this.rankOf("result", run.source) < this.rankOf("result", hit.resultSource);
        const same = hit.hg === f.hg && hit.ag === f.ag;
        if (hit.status === "finished" && !same && hit.resultSource !== run.source) {
          const mine = `${f.hg}-${f.ag}`, theirs = `${hit.hg}-${hit.ag}`;
          this.db.prepare("INSERT OR REPLACE INTO conflicts VALUES (?, 'result', ?, ?, ?, ?, ?)")
            .run(id, better ? hit.resultSource! : run.source, better ? theirs : mine, better ? run.source : hit.resultSource!, better ? mine : theirs, now);
        }
        if (hit.status !== "finished" || better || (hit.resultSource === run.source && !same)) {
          this.db.prepare("UPDATE fixtures SET status='finished', hg=?, ag=?, hthg=COALESCE(?, hthg), htag=COALESCE(?, htag), result_source=? WHERE id=?").run(f.hg!, f.ag!, f.hthg ?? null, f.htag ?? null, run.source, id);
          changed = changed || hit.status !== "finished" || !same;
          Object.assign(hit, { status: "finished", hg: f.hg, ag: f.ag, resultSource: run.source });
        }
      }
      if (f.referee || f.venue) this.db.prepare("UPDATE fixtures SET referee = COALESCE(?, referee), venue = COALESCE(?, venue) WHERE id = ?").run(f.referee ?? null, f.venue ?? null, id);
      if (changed) run.updated++; else run.duplicates++;
    }
    if (f.round || f.ending) this.db.prepare("UPDATE fixtures SET round = ?, ending = ? WHERE id = ?").run(f.round ?? null, f.ending ?? null, id);
    this.db.prepare("INSERT OR REPLACE INTO fixture_sources VALUES (?, ?, ?, ?, ?, ?)").run(id, run.source, f.ref ?? null, f.hg ?? null, f.ag ?? null, now);
    return id;
  }

  setCrest(teamId: number, url: string): void {
    this.db.prepare("UPDATE teams SET crest_url = ? WHERE id = ?").run(url, teamId);
  }

  /** Finds or adds a player as one source knows them. The same person in two sources stays two records, so their numbers are never blended. */
  player(source: string, ref: string, name: string, teamId: number | null, position: string | null = null, photo: string | null = null): number {
    return (this.db.prepare(`INSERT INTO players (source, source_ref, name, team_id, position, photo_url) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, source_ref) DO UPDATE SET name = excluded.name, team_id = COALESCE(excluded.team_id, team_id), position = COALESCE(excluded.position, position), photo_url = COALESCE(excluded.photo_url, photo_url) RETURNING id`)
      .get(source, ref, name, teamId, position, photo) as { id: number }).id;
  }
  playerTotals(playerId: number, comp: string, season: string, teamId: number | null, t: PlayerTotals): void {
    this.db.prepare("INSERT OR REPLACE INTO player_totals VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(playerId, comp, season, teamId,
      t.appearances ?? null, t.minutes ?? null, t.goals ?? null, t.penalties ?? null, t.assists ?? null, t.shots ?? null, t.keyPasses ?? null, t.tackles ?? null, t.interceptions ?? null, new Date().toISOString());
  }
}

export function seed(db: Db): void {
  const c = db.prepare("INSERT INTO competitions VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name");
  for (const x of COMPETITIONS) c.run(x.id, x.name, x.country, x.tier, x.doubleRound ? 1 : 0);
  const s = db.prepare("INSERT OR IGNORE INTO sources (id) VALUES (?)");
  for (const x of SOURCES) s.run(x.id);
  const p = db.prepare("INSERT OR IGNORE INTO source_priority VALUES (?, ?, ?)");
  for (const [field, list] of Object.entries(DEFAULT_PRIORITY)) list.forEach((src, i) => p.run(field, src, i + 1));
}
