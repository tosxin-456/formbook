import type { Db } from "./db.ts";
import { SOURCES } from "./registry.ts";
import { syncBadges } from "./sources/badges.ts";
import { syncArchive } from "./sources/europe.ts";
import { syncApiFootball, syncApiSquads, syncOddsApi } from "./sources/keyed.ts";
import { syncFootballDataUk } from "./sources/footballDataUk.ts";
import { syncFootballDataOrg, syncFpl, syncOpenfootball, syncOpenLigaDb } from "./sources/schedules.ts";
import { syncDetail, syncStatsBomb } from "./sources/statsbomb.ts";
import { syncSquads } from "./sources/wikipedia.ts";
import { syncWikipediaCups } from "./sources/wikipediaCups.ts";
import { Run, Store } from "./store.ts";

type Job = (store: Store, run: Run, job: string, arg?: number) => Promise<void>;

const ADAPTERS: Record<string, Job> = {
  "football-data-uk": syncFootballDataUk,
  openfootball: syncOpenfootball,
  engsoccerdata: syncArchive,
  fpl: syncFpl,
  openligadb: syncOpenLigaDb,
  statsbomb: (s, r, j, n) => (j === "detail" ? syncDetail(s, r, n) : syncStatsBomb(s, r, n)),
  wikipedia: (s, r, j) => (j === "cups" ? syncWikipediaCups(s, r) : syncSquads(s, r)),
  thesportsdb: (s, r) => syncBadges(s, r),
  "api-football": (s, r, j) => (j === "squads" ? syncApiSquads(s, r) : syncApiFootball(s, r)),
  "football-data-org": syncFootballDataOrg,
  "the-odds-api": syncOddsApi,
};

/** Order matters: the canonical source goes first so the others have teams to match against. */
export const DAILY = ["football-data-uk", "openfootball", "openligadb", "fpl", "football-data-org", "api-football", "the-odds-api", "thesportsdb"];

export function isReady(sourceId: string): boolean {
  const s = SOURCES.find((x) => x.id === sourceId);
  return !!s && s.access !== "blocked" && (!s.envKey || !!process.env[s.envKey]);
}

/** Runs one job and records how it went. Returns false on failure instead of throwing, so a chain can continue. */
export async function syncSource(db: Db, sourceId: string, job = "latest", arg?: number): Promise<boolean> {
  const store = new Store(db);
  if (!isReady(sourceId)) return false;
  // A run left open by a crashed process would otherwise look busy forever.
  db.prepare("UPDATE sync_runs SET status = 'failed', message = 'Interrupted', finished_at = ? WHERE status = 'running' AND started_at < ?").run(new Date().toISOString(), new Date(Date.now() - 30 * 60_000).toISOString());
  const run = new Run(db, sourceId, job);
  try {
    await ADAPTERS[sourceId](store, run, job, arg);
    run.finish();
    return true;
  } catch (err) {
    run.finish(err);
    return false;
  }
}

export async function syncAll(db: Db): Promise<void> {
  for (const id of DAILY) if (isReady(id)) await syncSource(db, id);
  await syncSource(db, "wikipedia", "cups");
}
