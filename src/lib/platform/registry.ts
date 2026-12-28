export interface Competition {
  id: string;
  name: string;
  country: string;
  tier: number;
  /** football-data.co.uk code: a division file ("E0") or an all-seasons file ("BRA"). */
  fd: string;
  fdKind: "division" | "country";
  /** Pairings meet more than once at the same ground in a season. */
  doubleRound?: boolean;
  openfootball?: string;
  openligadb?: string;
  footballDataOrg?: string;
  apiFootball?: number;
  oddsApi?: string;
  tz: string;
}

const div = (id: string, name: string, country: string, tier: number, fd: string, tz: string, extra: Partial<Competition> = {}): Competition => ({
  id, name, country, tier, fd, fdKind: "division", tz, ...extra,
});
const world = (fd: string, name: string, country: string, tz: string): Competition => ({
  id: fd, name, country, tier: 1, fd, fdKind: "country", tz, doubleRound: true,
});

const LON = "Europe/London", BER = "Europe/Berlin", ROM = "Europe/Rome", MAD = "Europe/Madrid", PAR = "Europe/Paris";

export const COMPETITIONS: Competition[] = [
  div("ENG1", "Premier League", "England", 1, "E0", LON, { openfootball: "en.1", footballDataOrg: "PL", apiFootball: 39, oddsApi: "soccer_epl" }),
  div("ENG2", "Championship", "England", 2, "E1", LON, { openfootball: "en.2", footballDataOrg: "ELC", apiFootball: 40, oddsApi: "soccer_efl_champ" }),
  div("ENG3", "League One", "England", 3, "E2", LON, { apiFootball: 41, oddsApi: "soccer_england_league1" }),
  div("ENG4", "League Two", "England", 4, "E3", LON, { apiFootball: 42, oddsApi: "soccer_england_league2" }),
  div("ENG5", "National League", "England", 5, "EC", LON, { apiFootball: 43 }),
  div("ESP1", "La Liga", "Spain", 1, "SP1", MAD, { openfootball: "es.1", footballDataOrg: "PD", apiFootball: 140, oddsApi: "soccer_spain_la_liga" }),
  div("ESP2", "Segunda División", "Spain", 2, "SP2", MAD, { apiFootball: 141, oddsApi: "soccer_spain_segunda_division" }),
  div("GER1", "Bundesliga", "Germany", 1, "D1", BER, { openfootball: "de.1", openligadb: "bl1", footballDataOrg: "BL1", apiFootball: 78, oddsApi: "soccer_germany_bundesliga" }),
  div("GER2", "2. Bundesliga", "Germany", 2, "D2", BER, { openligadb: "bl2", apiFootball: 79, oddsApi: "soccer_germany_bundesliga2" }),
  div("ITA1", "Serie A", "Italy", 1, "I1", ROM, { openfootball: "it.1", footballDataOrg: "SA", apiFootball: 135, oddsApi: "soccer_italy_serie_a" }),
  div("ITA2", "Serie B", "Italy", 2, "I2", ROM, { apiFootball: 136, oddsApi: "soccer_italy_serie_b" }),
  div("FRA1", "Ligue 1", "France", 1, "F1", PAR, { openfootball: "fr.1", footballDataOrg: "FL1", apiFootball: 61, oddsApi: "soccer_france_ligue_one" }),
  div("FRA2", "Ligue 2", "France", 2, "F2", PAR, { apiFootball: 62, oddsApi: "soccer_france_ligue_two" }),
  div("NED1", "Eredivisie", "Netherlands", 1, "N1", "Europe/Amsterdam", { openfootball: "nl.1", footballDataOrg: "DED", apiFootball: 88, oddsApi: "soccer_netherlands_eredivisie" }),
  div("BEL1", "Pro League", "Belgium", 1, "B1", "Europe/Brussels", { doubleRound: true, apiFootball: 144, oddsApi: "soccer_belgium_first_div" }),
  div("POR1", "Primeira Liga", "Portugal", 1, "P1", "Europe/Lisbon", { openfootball: "pt.1", footballDataOrg: "PPL", apiFootball: 94, oddsApi: "soccer_portugal_primeira_liga" }),
  div("TUR1", "Süper Lig", "Turkey", 1, "T1", "Europe/Istanbul", { apiFootball: 203, oddsApi: "soccer_turkey_super_league" }),
  div("GRE1", "Super League", "Greece", 1, "G1", "Europe/Athens", { doubleRound: true, apiFootball: 197, oddsApi: "soccer_greece_super_league" }),
  div("SCO1", "Scottish Premiership", "Scotland", 1, "SC0", LON, { doubleRound: true, apiFootball: 179, oddsApi: "soccer_spl" }),
  div("SCO2", "Scottish Championship", "Scotland", 2, "SC1", LON, { doubleRound: true, apiFootball: 180 }),
  div("SCO3", "Scottish League One", "Scotland", 3, "SC2", LON, { doubleRound: true, apiFootball: 183 }),
  div("SCO4", "Scottish League Two", "Scotland", 4, "SC3", LON, { doubleRound: true, apiFootball: 184 }),
  world("ARG", "Liga Profesional", "Argentina", "America/Argentina/Buenos_Aires"),
  world("AUT", "Austrian Bundesliga", "Austria", "Europe/Vienna"),
  world("BRA", "Brasileirão", "Brazil", "America/Sao_Paulo"),
  world("CHN", "Chinese Super League", "China", "Asia/Shanghai"),
  world("DNK", "Superliga", "Denmark", "Europe/Copenhagen"),
  world("FIN", "Veikkausliiga", "Finland", "Europe/Helsinki"),
  world("IRL", "League of Ireland", "Ireland", "Europe/Dublin"),
  world("JPN", "J1 League", "Japan", "Asia/Tokyo"),
  world("MEX", "Liga MX", "Mexico", "America/Mexico_City"),
  world("NOR", "Eliteserien", "Norway", "Europe/Oslo"),
  world("POL", "Ekstraklasa", "Poland", "Europe/Warsaw"),
  world("ROU", "Romanian Superliga", "Romania", "Europe/Bucharest"),
  world("RUS", "Russian Premier League", "Russia", "Europe/Moscow"),
  world("SWE", "Allsvenskan", "Sweden", "Europe/Stockholm"),
  world("SWZ", "Swiss Super League", "Switzerland", "Europe/Zurich"),
  world("USA", "Major League Soccer", "USA", "America/New_York"),
];

/** Cups between countries. Kept apart from COMPETITIONS because the match model is trained and tested on leagues only. */
export const EUROPE = [
  { id: "EUR-CL", name: "Champions League", file: "cl", from: 2011 },
  { id: "EUR-EL", name: "Europa League", file: "el", from: 2020 },
  { id: "EUR-ECL", name: "Conference League", file: "conf", from: 2021 },
];

export const COMPETITION_BY_ID = new Map(COMPETITIONS.map((c) => [c.id, c]));

export type SourceAccess = "open" | "key" | "blocked";

export interface SourceInfo {
  id: string;
  name: string;
  website: string;
  category: string;
  access: SourceAccess;
  envKey?: string;
  terms: string;
  /** What we found when we looked at it: shown as written in the data centre. */
  finding: string;
  jobs: { id: string; label: string; help: string }[];
}

export const SOURCES: SourceInfo[] = [
  {
    id: "football-data-uk", name: "Football-Data.co.uk", website: "https://www.football-data.co.uk/data.php",
    category: "Results, match statistics, odds", access: "open",
    terms: "Free CSV downloads for personal use. No key, no published rate limit; we space requests out.",
    finding: "The main historical source. 22 divisions from 1993, 16 more leagues from 2012, and upcoming fixtures with odds.",
    jobs: [
      { id: "latest", label: "Sync latest", help: "This season's results plus upcoming fixtures and odds." },
      { id: "backfill", label: "Backfill history", help: "Imports any past season not stored yet. Seasons already stored are skipped." },
    ],
  },
  {
    id: "openfootball", name: "openfootball", website: "https://github.com/openfootball/football.json",
    category: "Season fixture lists", access: "open", terms: "Public domain (CC0).",
    finding: "Adds full-season schedules for eight leagues, and European cup results: Champions League from 2011, Europa League from 2020, Conference League from 2021. Its results lag behind, so league results only fill gaps.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Full-season fixture lists and European cup results." }],
  },
  {
    id: "engsoccerdata", name: "engsoccerdata", website: "https://github.com/jalapic/engsoccerdata",
    category: "European Cup and Champions League archive", access: "open", terms: "Open source (GPL). Credit James P. Curley.",
    finding: "Every European Cup and Champions League match from 1955 to 2011, so clubs from different countries have a head to head.",
    jobs: [{ id: "latest", label: "Import archive", help: "Reads the archive once. Running it again changes nothing." }],
  },
  {
    id: "wikipedia", name: "Wikipedia", website: "https://en.wikipedia.org/",
    category: "Current squads, shirt numbers, positions, photos", access: "open", terms: "Text is CC BY-SA 4.0 and must be credited. Each photo has its own free licence, shown on its Commons page.",
    finding: "Read through the official API. Volunteers keep it, so a squad can be days or weeks behind. A club's squad is fetched when someone opens it and kept for a week. Also gives this season's Champions, Europa and Conference League results until openfootball publishes them.",
    jobs: [{ id: "latest", label: "Sync squads", help: "Squads for every top flight. Takes about two hours the first time, because Wikipedia asks readers to go slowly." }, { id: "cups", label: "European results", help: "Finished Champions, Europa and Conference League matches from this season." }],
  },
  {
    id: "thesportsdb", name: "TheSportsDB", website: "https://www.thesportsdb.com/",
    category: "Club badges", access: "open",
    terms: "Its free key is for building and testing. An app in an app store needs a paid plan. Badges are the clubs' trademarks, and each one's licence must be checked before the app is made public.",
    finding: "Supplies badges for clubs that no other source has one for. Only badges are taken; no scores or statistics.",
    jobs: [{ id: "latest", label: "Sync badges", help: "Fetches badges for top-flight clubs that don't have one." }],
  },
  {
    id: "fpl", name: "Fantasy Premier League API", website: "https://fantasy.premierleague.com/",
    category: "Premier League fixtures, players, availability", access: "open",
    terms: "Public endpoints used by the official game. Undocumented, so treated as best effort.",
    finding: "Already powered this app's player pages. Now also supplies injuries, suspensions and kickoff changes.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Fixtures, player totals, injuries and suspensions." }],
  },
  {
    id: "openligadb", name: "OpenLigaDB", website: "https://www.openligadb.de/",
    category: "German fixtures, results and scorers", access: "open", terms: "Open Database License (ODbL). Attribution required.",
    finding: "Covers the top two German divisions. Cross-checks results, and supplies club crests and this season's goalscorers. It doesn't record minutes or assists.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Bundesliga and 2. Bundesliga." }],
  },
  {
    id: "statsbomb", name: "StatsBomb Open Data", website: "https://github.com/statsbomb/open-data",
    category: "Event data: shots, passes, pressures, lineups", access: "open",
    terms: "Free for research and non-commercial analysis under StatsBomb's user agreement. Must credit StatsBomb.",
    finding: "Rich but selective: recent tournaments, and nearly every match of 2015-16 in England, Spain, Italy and France. Nothing current. Powers shot maps, player scores and the player comparison, not predictions.",
    jobs: [{ id: "latest", label: "Import next matches", help: "Imports the next batch of matches with full event data." }],
  },
  {
    id: "api-football", name: "API-Football", website: "https://www.api-football.com/documentation-v3",
    category: "Live fixtures, injuries, players", access: "key", envKey: "API_FOOTBALL_KEY",
    terms: "Account required. The free plan is limited to 100 requests a day and to certain seasons.",
    finding: "Reachable, but it refuses requests without a key. The integration is written and has not been run against a real account.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Upcoming fixtures, injuries, top scorers and assists." }],
  },
  {
    id: "football-data-org", name: "football-data.org", website: "https://www.football-data.org/documentation/quickstart",
    category: "Fixtures, results, top scorers", access: "key", envKey: "FOOTBALL_DATA_ORG_KEY",
    terms: "Free token covers 12 competitions at 10 requests a minute. Attribution required.",
    finding: "Reachable. Match data needs a free token, which would also add this season's top scorers for La Liga, Serie A and Ligue 1. The integration is written and has not been run against a real account.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Season fixtures, results, club crests and top scorers." }],
  },
  {
    id: "the-odds-api", name: "The Odds API", website: "https://the-odds-api.com/liveapi/guides/v4/",
    category: "Bookmaker odds and movement", access: "key", envKey: "THE_ODDS_API_KEY",
    terms: "Free plan has a monthly credit allowance; historical odds are paid.",
    finding: "Reachable, but it refuses requests without a key. The integration is written and has not been run against a real account.",
    jobs: [{ id: "latest", label: "Sync latest", help: "Current match and total-goals odds." }],
  },
  {
    id: "metrica", name: "Metrica Sports sample data", website: "https://github.com/metrica-sports/sample-data",
    category: "Player and ball tracking", access: "blocked", terms: "Free sample for research.",
    finding: "Reachable, but the three matches are anonymised, so they can't be tied to any team we predict. Not imported.", jobs: [],
  },
  {
    id: "betfair", name: "Betfair Exchange", website: "https://developer.betfair.com/",
    category: "Exchange prices", access: "blocked", terms: "Needs a verified Betfair account and an approved app key.",
    finding: "Not integrated directly. Betfair closing prices do arrive through Football-Data.co.uk.", jobs: [],
  },
  {
    id: "understat", name: "Understat", website: "https://understat.com/", category: "Expected goals", access: "blocked",
    terms: "No documented API or data licence.",
    finding: "Data is only available by scraping its pages, so it is not integrated.", jobs: [],
  },
  {
    id: "fbref", name: "FBref", website: "https://fbref.com/", category: "Advanced statistics", access: "blocked",
    terms: "Site terms restrict automated collection.",
    finding: "Refused our request with a bot challenge (HTTP 403). Not integrated.", jobs: [],
  },
  {
    id: "kaggle", name: "Kaggle datasets", website: "https://www.kaggle.com/datasets?search=football", category: "Community datasets", access: "blocked",
    terms: "Needs a Kaggle login; the licence varies by dataset.",
    finding: "Not imported. Popular match datasets there overlap with Football-Data.co.uk, which we read directly. The player sets are mostly copied from FBref and Transfermarkt without a clear right to share them.", jobs: [],
  },
  {
    id: "espn-sofascore-transfermarkt", name: "ESPN, Sofascore, Transfermarkt", website: "https://www.espn.com/soccer/", category: "Supplementary", access: "blocked",
    terms: "No documented public API.",
    finding: "Only undocumented endpoints exist, so none are used.", jobs: [],
  },
];

/** Lower rank wins when two sources disagree. Stored in the database so it can be changed there. */
export const DEFAULT_PRIORITY: Record<"result" | "kickoff", string[]> = {
  result: ["football-data-uk", "api-football", "football-data-org", "fpl", "openligadb", "statsbomb", "openfootball", "engsoccerdata", "wikipedia"],
  kickoff: ["fpl", "api-football", "football-data-org", "football-data-uk", "openligadb", "the-odds-api", "openfootball", "statsbomb", "engsoccerdata", "wikipedia"],
};
