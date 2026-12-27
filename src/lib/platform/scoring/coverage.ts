// What each source of player data really holds, counted from the database rather than from its brochure.
import { all, getSources, one, untilNextImport, type SourceStatus } from "../queries.ts";
import { getEntries, getPools } from "./data.ts";
import { MODELS, PROFILE, STAT } from "./metrics.ts";

export interface PlayerSource { id: string; name: string; website: string; price: string; state: SourceStatus["state"]; commercial: string; limits: string; has: string[]; lacks: string[]; warnings: string[]; players: number; appearances: number | null; competitions: { name: string; seasons: string[]; players: number }[]; lastSync: string | null; note: string }
interface Facts { id: string; price: string; commercial: string; limits: string; lacks: string[]; warnings: string[]; note?: string; has?: string[]; name?: string; website?: string }
const FACTS: Facts[] = [
  { id: "statsbomb", price: "Free", commercial: "No. Research and other non-commercial use only, and StatsBomb must be credited.", limits: "None published. It's a public file store.", lacks: ["Dates of birth", "Expected goals after the shot", "On-ball value", "Anything from the current season"], warnings: ["The newest competitions are Euro 2024 and Copa América 2024.", "Chosen matches only. Leagues other than 2015-16 are mostly one club's games, so they aren't ranked."] },
  { id: "fpl", price: "Free", commercial: "Not stated. The endpoints are the game's own and undocumented.", limits: "None published. We ask a few times a day.", lacks: ["Passes", "Duels and aerial duels", "Dribbles", "Mistakes", "Shots", "Nationality"], warnings: ["Premier League only.", "Too little for a position score."], has: ["Minutes and starts", "Goals and assists", "Expected goals and assists", "Tackles", "Balls won back", "Blocks, clearances and interceptions together", "Saves, goals conceded, clean sheets"] },
  { id: "wikipedia", price: "Free", commercial: "Yes, with credit and the same licence (CC BY-SA 4.0). Photos have their own licences.", limits: "Polite use. We make one request at a time.", lacks: ["Assists", "Every kind of in-match statistic"], warnings: ["Kept by volunteers, so squads and goals can lag.", "Supplies ages and photos, and helps tell players with the same name apart."], has: ["Date of birth", "Nationality", "Positions", "League and European games and goals", "Caps"] },
  { id: "openligadb", price: "Free", commercial: "Yes, with credit, under the Open Database License.", limits: "None published.", lacks: ["Minutes", "Assists", "Everything else"], warnings: ["Goalscorers in Germany only."], has: ["Goals", "Penalties"] },
  { id: "api-football", price: "Free plan, then paid", commercial: "Depends on the plan. Check its terms before launch.", limits: "100 requests a day on the free plan, and only some seasons.", lacks: ["Expected goals", "Progressive passes and carries", "Pressures", "Mistakes leading to shots"], warnings: ["The code is written but has never run against a real account."], has: ["Minutes and starts", "Goals and assists", "Chances created", "Dribbles", "Tackles", "Saves"] },
  { id: "football-data-org", price: "Free plan, then paid", commercial: "Depends on the plan. Credit required.", limits: "10 requests a minute on the free plan.", lacks: ["Minutes", "All defensive and passing figures"], warnings: ["The code is written but has never run against a real account."], has: ["Top scorers", "Assists for top scorers"] },
];
const NOT_CONNECTED: { name: string; website: string; price: string; why: string }[] = [
  { name: "Wyscout match events 2017-18 (Pappalardo and others)", website: "https://figshare.com/collections/_/4415000", price: "Free", why: "Every match of the five big leagues that season, plus World Cup 2018 and Euro 2016. The archive lists it as CC BY 4.0 but another catalogue calls it non-commercial, so the licence needs settling first. The most useful one to add next." },
  { name: "Kaggle", website: "https://www.kaggle.com/datasets?search=football+players", price: "Free with an account", why: "Needs a login to download. The popular player sets are copied from FBref and Transfermarkt with no clear right to share them, so none are used." },
  { name: "DataMB", website: "https://datamb.football/", price: "Free to read", why: "Its site rules ask programs not to read its data files, and it offers no interface or licence for reuse. Good for looking someone up by hand." },
  { name: "UEFA Champions League Fantasy", website: "https://gaming.uefa.com/", price: "Free to play", why: "UEFA's terms forbid scripts collecting its content and building a database from it." },
  { name: "Metrica Sports sample", website: "https://github.com/metrica-sports/sample-data", price: "Free", why: "Three matches with the players' names removed, so no figure can be tied to a person." },
  { name: "FBref", website: "https://fbref.com/", price: "Free to read", why: "Blocks automated reading and its terms restrict it." },
  { name: "Understat, Sofascore and Transfermarkt", website: "https://understat.com/", price: "Free to read", why: "No documented interface or licence for reuse. Taking their pages by program would break their terms." },
];
export const notConnected = () => NOT_CONNECTED;

export function getPlayerSources(): PlayerSource[] {
  const live = getSources(), counts = untilNextImport("player source counts", () => {
    const ev = all<{ source: string; name: string; season: string; n: number; apps: number }>("SELECT e.source, c.name, f.season, count(DISTINCT e.player_id) AS n, count(*) AS apps FROM player_event e JOIN fixtures f ON f.id = e.fixture_id JOIN competitions c ON c.id = f.competition_id GROUP BY 1, 2, 3");
    const fpl = all<{ source: string; name: string; season: string; n: number; apps: number | null }>("SELECT 'fpl' AS source, 'Premier League' AS name, season, count(*) AS n, NULL AS apps FROM player_stats GROUP BY season");
    const api = all<{ source: string; name: string; season: string; n: number; apps: number | null }>("SELECT x.source, c.name, x.season, count(*) AS n, NULL AS apps FROM player_season x JOIN competitions c ON c.id = x.competition_id GROUP BY 1, 2, 3");
    const squads = all<{ source: string; name: string; season: string; n: number; apps: number | null }>("SELECT 'wikipedia' AS source, 'Current squads' AS name, 'now' AS season, count(*) AS n, NULL AS apps FROM squad_players HAVING n > 0");
    return { rows: [...ev, ...fpl, ...api, ...squads], people: new Map(all<{ source: string; n: number }>("SELECT source, count(*) AS n FROM players GROUP BY 1").map((r) => [r.source, r.n])) };
  });
  return FACTS.flatMap((f): PlayerSource[] => {
    const s = live.find((x) => x.info.id === f.id);
    if (!s) return [];
    const rows = counts.rows.filter((r) => r.source === f.id), comps = new Map<string, { seasons: Set<string>; players: number }>();
    for (const r of rows) { const c = comps.get(r.name) ?? { seasons: new Set(), players: 0 }; c.seasons.add(r.season); c.players += r.n; comps.set(r.name, c); }
    return [{ id: f.id, name: s.info.name, website: s.info.website, price: f.price, state: s.state, commercial: f.commercial, limits: f.limits, has: f.has ?? ["Passes, carries and dribbles", "Shots and expected goals", "Tackles, interceptions, blocks and clearances", "Aerial duels", "Pressures", "Mistakes", "Goalkeeping", "Nationality"], lacks: f.lacks, warnings: f.warnings, note: s.info.finding, lastSync: s.lastSuccess, players: f.id === "wikipedia" ? rows[0]?.n ?? 0 : counts.people.get(f.id) ?? 0, appearances: rows.some((r) => r.apps != null) ? rows.reduce((t, r) => t + (r.apps ?? 0), 0) : null, competitions: [...comps].map(([name, c]) => ({ name, seasons: [...c.seasons].sort(), players: c.players })) }];
  });
}

/** For each competition: how many players have a score, and which figures exist, by position. */
export const getPoolCoverage = () => untilNextImport("pool coverage", () => getPools().map((p) => {
  const l = getEntries(p.id);
  return { id: p.id, label: p.label, players: new Set(l.map((e) => e.id)).size, scored: l.filter((e) => e.scored.score != null).length, ages: l.filter((e) => e.age != null).length, entries: l.length,
    byModel: MODELS.map((m) => { const g = l.filter((e) => e.model === m.id); return { id: m.id, name: m.plural, n: g.length, coverage: g.length ? g.reduce((s, e) => s + e.scored.coverage, 0) / g.length : null, completeness: g.length ? g.reduce((s, e) => s + e.scored.completeness, 0) / g.length : null }; }) };
}));
export const getLinks = () => untilNextImport("links", () => {
  const rows = all<{ source: string; evidence: string; joined: number; n: number }>("SELECT p.source, l.evidence, l.person LIKE 'wiki:%' AS joined, count(*) AS n FROM player_links l JOIN players p ON p.id = l.player_id GROUP BY 1, CASE WHEN l.person LIKE 'wiki:%' OR l.evidence NOT LIKE 'Two records%' THEN l.evidence ELSE 'Two records' END, 3 ORDER BY 4 DESC"), unlinked = one<{ n: number }>("SELECT count(*) AS n FROM players p LEFT JOIN player_links l ON l.player_id = p.id WHERE l.player_id IS NULL")?.n ?? 0;
  return { joined: rows.filter((r) => r.joined), apart: rows.filter((r) => !r.joined).map((r) => ({ ...r, evidence: r.evidence.startsWith("Two records") ? "Two records from one source looked like the same person, so neither was joined" : r.evidence })), unlinked };
});
export const statNames = (m: string) => PROFILE[m as keyof typeof PROFILE].map((id) => STAT.get(id)!.name);
