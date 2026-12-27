// Club badges from TheSportsDB, through its documented free key ("123" is printed in its documentation, so it isn't
// a secret). One request per league: the season's first 15 matches name nearly every club in it. The free plan
// allows 30 requests a minute, and badges hardly change, so leagues that already have them all are skipped.
import { fetchText } from "../http.ts";
import { COMPETITIONS } from "../registry.ts";
import type { Run, Store } from "../store.ts";

export const LEAGUES: Record<string, number> = {
  ENG1: 4328, ESP1: 4335, ITA1: 4332, GER1: 4331, FRA1: 4334, NED1: 4337, BEL1: 4338, POR1: 4344, TUR1: 4339, GRE1: 4336, SCO1: 4330, ARG: 4406, AUT: 4621, BRA: 4351,
  CHN: 4359, DNK: 4340, FIN: 4636, IRL: 4643, JPN: 4633, MEX: 4350, NOR: 4358, POL: 4422, ROU: 4691, RUS: 4355, SWE: 4347, SWZ: 4675, USA: 4346,
};
interface Event { strLeague?: string; strHomeTeam?: string; strAwayTeam?: string; strHomeTeamBadge?: string | null; strAwayTeamBadge?: string | null }

/** Each club named in a list of matches, with its badge. Anything not served by TheSportsDB itself is ignored. */
export function badgesIn(events: Event[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of events) for (const [name, url] of [[e.strHomeTeam, e.strHomeTeamBadge], [e.strAwayTeam, e.strAwayTeamBadge]]) if (name && url && /^https:\/\/(r2|www)\.thesportsdb\.com\/images\//.test(url)) out.set(name, `${url}/small`);
  return out;
}
/** Our "2026-27" is their "2026-2027"; a calendar-year season is the same in both. */
export const theirSeason = (s: string, back = 0): string => { const y = Number(s.slice(0, 4)) - back; return s.includes("-") ? `${y}-${y + 1}` : String(y); };

export async function syncBadges(store: Store, run: Run): Promise<void> {
  const bare = store.db.prepare("SELECT count(DISTINCT t.id) AS n FROM fixtures f JOIN teams t ON t.id IN (f.home_id, f.away_id) WHERE f.competition_id = ? AND f.season = ? AND t.crest_url IS NULL");
  const has = store.db.prepare("SELECT crest_url AS c FROM teams WHERE id = ?");
  for (const c of COMPETITIONS.filter((x) => LEAGUES[x.id])) {
    const season = (store.db.prepare("SELECT max(season) AS s FROM fixtures WHERE competition_id = ?").get(c.id) as { s: string | null }).s;
    if (!season) continue;
    // Last season's list fills in a club that didn't play in this season's first 15 matches.
    for (const back of [0, 1]) {
      if (!(bare.get(c.id, season) as { n: number }).n) break;
      try {
        const raw = JSON.parse(await fetchText(store.db, run.source, `https://www.thesportsdb.com/api/v1/json/123/eventsseason.php?id=${LEAGUES[c.id]}&s=${theirSeason(season, back)}`, { gapMs: 2200, attempts: 5 })) as { events: Event[] | null };
        const found = badgesIn(raw.events ?? []), ids = store.resolveTeams(run, c.id, season, [...found.keys()]);
        run.read += found.size;
        for (const [name, id] of ids) if (!(has.get(id) as { c: string | null }).c) { store.setCrest(id, found.get(name)!); run.updated++; }
      } catch (err) { run.failed++; run.log("warn", `${c.name}: ${err instanceof Error ? err.message : err}`); }
    }
    run.log("info", `${c.country}: ${(bare.get(c.id, season) as { n: number }).n} clubs still without a badge`);
  }
}
