// Matches between clubs of different countries. Two open files cover them: a season-by-season text file from
// openfootball (2011 on) and the engsoccerdata archive of the European Cup and Champions League (1955 to 2010).
import type { Db } from "../db.ts";
import { transaction } from "../db.ts";
import { int, parseCsv } from "../csv.ts";
import { fetchText, HttpError } from "../http.ts";
import { displayName, fold, matchTeam, parseDate, seasonStartYear, similarity, zonedToUtc } from "../normalise.ts";
import { COMPETITIONS, EUROPE } from "../registry.ts";
import type { Run, Store } from "../store.ts";

export const COUNTRIES: Record<string, string> = {
  ALB: "Albania", AND: "Andorra", ARM: "Armenia", AUT: "Austria", AZE: "Azerbaijan", BEL: "Belgium", BIH: "Bosnia and Herzegovina", BLR: "Belarus", BUL: "Bulgaria", CRO: "Croatia", CYP: "Cyprus", CZE: "Czechia",
  DEN: "Denmark", ENG: "England", ESP: "Spain", EST: "Estonia", FIN: "Finland", FRA: "France", FRO: "Faroe Islands", GEO: "Georgia", GER: "Germany", GIB: "Gibraltar", GRE: "Greece", HUN: "Hungary", IRL: "Ireland", ISL: "Iceland",
  ISR: "Israel", ITA: "Italy", KAZ: "Kazakhstan", KOS: "Kosovo", LIE: "Liechtenstein", LTU: "Lithuania", LUX: "Luxembourg", LVA: "Latvia", MCO: "France", MDA: "Moldova", MKD: "North Macedonia", MLT: "Malta", MNE: "Montenegro",
  NED: "Netherlands", NIR: "Northern Ireland", NOR: "Norway", POL: "Poland", POR: "Portugal", ROU: "Romania", RUS: "Russia", SCO: "Scotland", SMR: "San Marino", SRB: "Serbia", SUI: "Switzerland", SVK: "Slovakia", SVN: "Slovenia",
  SWE: "Sweden", TUR: "Turkey", UKR: "Ukraine", WAL: "Wales",
};
/** Clubs that play in another country's league, so that is where their other matches are stored. */
const PLAYS_IN: Record<string, string> = { "Swansea City": "England", "Cardiff City": "England", "Wrexham": "England", "FC Vaduz": "Switzerland", "Derry City": "Ireland" };
/** Drops the FK, SK or PFC in front of a new club's name, the way fans say it. */
const tidy = (n: string) => n.replace(/^(?:FK|SK|ŠK|NK|KF|KS|PFC|MFK|FBK|HNK|MSK|DSO|TJ|AC|1\. FC)\s+(?=\S{4})/, "").replace(/\s+(?:FK|FC)$/, "");
export const countryOf = (code: string, name: string): string | null => PLAYS_IN[name] ?? COUNTRIES[code] ?? null;

export interface CupMatch { round: string; date: string; time: string | null; home: string; homeCode: string; away: string; awayCode: string; hg: number; ag: number; hthg: number | null; htag: number | null; ending: string | null }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** Dates in the files often leave out the year. The weekday settles which half of the season is meant. */
export function cupDate(line: string, start: number): string | null {
  const m = /^\s*(\w{3})\w*\s+(\w{3})\w*\s+(\d{1,2})(?:\s+(\d{4}))?\s*$/.exec(line);
  if (!m) return null;
  const wd = DAYS.indexOf(m[1].toLowerCase()), mo = MONTHS.indexOf(m[2].toLowerCase());
  if (wd < 0 || mo < 0) return null;
  for (const y of m[4] ? [+m[4]] : [start, start + 1]) {
    const d = new Date(Date.UTC(y, mo, +m[3]));
    if (d.getUTCMonth() === mo && (m[4] || d.getUTCDay() === wd)) return d.toISOString().slice(0, 10);
  }
  return null;
}
const ROUNDS: Record<string, string> = { quarterfinals: "Quarter-final", semifinals: "Semi-final", final: "Final", "round of 16": "Round of 16", sechzehntelfinale: "Round of 32", playoffs: "Play-off", league: "League phase", "league phase": "League phase" };
function roundName(raw: string): string {
  const parts = raw.trim().replace(/^Finals,\s*/i, "").split(/,\s*/), g = /^(?:Group|Gruppe)\s+(\w)$/i.exec(parts[0]);
  return g ? `Group ${g[1]}` : ROUNDS[parts[0].toLowerCase()] ?? parts[0];
}

/** Reads openfootball's plain-text format. Matches without a played score (cancelled, or awarded by a committee) are left out and counted. */
export function parseCupText(text: string, start: number): { matches: CupMatch[]; skipped: string[] } {
  const matches: CupMatch[] = [], skipped: string[] = [];
  let round = "", date: string | null = null, time: string | null = null;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (line.startsWith("▪")) { round = roundName(line.slice(1)); continue; }
    const d = cupDate(line, start);
    if (d) { date = d; time = null; continue; }
    const m = /^\s+(?:(\d{1,2}:\d{2})\s+)?(.+?) \(([A-Z]{3})\)\s+v\s+(.+?) \(([A-Z]{3})\)\s+(.*?)\s*$/.exec(line);
    if (!m) continue;
    if (m[1]) time = m[1];
    const s = /^(?:(\d+)-(\d+) pen\. )?(\d+)-(\d+)( a\.e\.t\.)?(?: \((?:\d+-\d+, )?(\d+)-(\d+)\))?$/.exec(m[6]);
    if (!s || !date) { skipped.push(line.trim()); continue; }
    // "2-1 a.e.t. (2-1)" gives only the score after 90 minutes in brackets, so there is no half-time score to keep.
    const half = s[6] != null && (!s[5] || m[6].includes(", "));
    matches.push({ round, date, time, home: m[2].trim(), homeCode: m[3], away: m[4].trim(), awayCode: m[5], hg: +s[3], ag: +s[4], hthg: half ? +s[6] : null, htag: half ? +s[7] : null, ending: s[1] != null ? `pens ${s[1]}-${s[2]}` : s[5] ? "aet" : null });
  }
  return { matches, skipped };
}

function archiveRound(raw: string): string {
  const g = /^Group(\w)(?:-(prelim|inter))?$/.exec(raw);
  if (g) return `Group ${g[1]}${g[2] === "inter" ? ", second group stage" : ""}`;
  return ({ QF: "Quarter-final", SF: "Semi-final", final: "Final", R16: "Round of 16", Round1: "First round", Round2: "Second round", prelim: "Preliminary round", "Q-1": "First qualifying round", "Q-2": "Second qualifying round", "Q-3": "Third qualifying round", "Q-PO": "Play-off" } as Record<string, string>)[raw] ?? "Early round";
}
export function parseArchive(csv: string): (CupMatch & { season: number })[] {
  const out: (CupMatch & { season: number })[] = [];
  for (const r of parseCsv(csv)) {
    const date = parseDate(r.Date), extra = r.aet !== "NA" && r.aet !== "", hg = int(extra ? r.aethgoal : r.hgoal), ag = int(extra ? r.aetvgoal : r.vgoal), ht = /^(\d+)-(\d+)$/.exec(r.HT ?? ""), pens = /^(\d+)-(\d+)$/.exec(r.pens ?? "");
    if (!date || hg == null || ag == null) continue;
    out.push({ season: +r.Season, round: archiveRound(r.round), date, time: null, home: r.home, homeCode: r.hcountry, away: r.visitor, awayCode: r.vcountry, hg, ag, hthg: ht ? +ht[1] : null, htag: ht ? +ht[2] : null, ending: pens ? `pens ${pens[1]}-${pens[2]}` : extra ? "aet" : null });
  }
  return out;
}

/** Names no rule can place, checked by hand: other spellings, translations and the names clubs used at the time. */
const SAME_CLUB: Record<string, string> = {
  "Lazio Roma": "Lazio", "Internazionale": "Inter", "AC Chievo Verona": "Chievo", "Athletic Bilbao": "Ath Bilbao", "RCD Mallorca": "Mallorca", "Bor. Mönchengladbach": "M'gladbach", "Frankfurter SG Eintracht": "Ein Frankfurt",
  "SC Motor Jena": "CZ Jena", "FC Carl Zeiss Jena": "CZ Jena", "FC Karl-Marx-Stadt": "Chemnitz", "TSV 1860 Munchen": "Munich 1860", "CSKA Moskva": "CSKA Moscow", "Dinamo Moskva": "Dynamo Moscow", "İstanbul Başakşehir": "Buyuksehyr",
  "Grasshoppers Zurich": "Grasshoppers", "CCA Bucuresti": "FCSB", "Steaua Bucuresti": "FCSB", "FC Steaua Bucureşti": "FCSB", "Sporting Braga": "Sp Braga", "Club Brugge KV": "Club Brugge", "Royale Union Saint-Gilloise": "St. Gilloise", "Union Saint-Gilloise": "St. Gilloise",
  "AEK Athen": "AEK", "AEK Athens": "AEK", "AIK Solna": "AIK", "Heart of Midlothian": "Hearts", "Abderden": "Aberdeen", "FC København": "FC Copenhagen", "Kobenhavn": "FC Copenhagen", "Rapid Wien": "SK Rapid", "Linzer ASK": "LASK",
  "SSW Innsbruck": "Wacker Innsbruck", "HJK Helsinki": "HJK", "Kuopion PS": "KuPS", "TPS Turku": "TPS", "Helsingfors IFK": "HIFK",
  "GNK Dinamo Zagreb": "Dinamo Zagreb", "Omonia Nikosia": "Omonia Nicosia", "Dinamo Kiev": "Dynamo Kyiv", "Zorya Lugansk": "Zorya Luhansk", "Zorya Voroshilovgrad": "Zorya Luhansk", "FC Sheriff": "Sheriff Tiraspol", "Qarabağ FK": "Qarabağ", "Qarabağ Ağdam FK": "Qarabağ",
  "Partizan": "Partizan Belgrade", "Ferencvárosi TC": "Ferencvaros", "Budapest Honved SE": "Honved", "Kispesti Honved": "Honved", "Budapesti Voros Lobogo": "MTK", "Raba ETO Gyor": "Gyori ETO", "CDNA Sofia": "CSKA Sofia", "Vitosha Sofia": "Levski Sofia",
  "Flora Tallinn": "FC Flora", "FK Žalgiris": "Zalgiris Vilnius", "FK Zalgiris Vilnius": "Zalgiris Vilnius", "HSK Zrinjski Mostar": "Zrinjski Mostar", "SK Slovan Bratislava": "Slovan Bratislava", "ŠK Slovan Bratislava": "Slovan Bratislava", "SK Slavia Praha": "Slavia Praha",
  "Spartak TAZ Trnava": "Spartak Trnava", "FK Crvena Zvezda": "Crvena Zvezda", "FK Shakhtar Donetsk": "Shakhtar Donetsk", "AC Sparta Praha": "Sparta Praha",
  "Slavia Prague": "Slavia Praha", "Sparta Prague": "Sparta Praha", "Red Star Belgrade": "Crvena Zvezda", "Ludogorets Razgrad": "PFC Ludogorets Razgrad", "Omonia": "Omonia Nicosia", "Celje": "NK Celje", "Rijeka": "HNK Rijeka", "AGF": "Aarhus", "Pafos": "Paphos FC", "Universitatea Craiova": "Univ. Craiova",
};
/** Clubs that look like another one by name but aren't. */
const OWN_CLUB = new Set(["B 1903 Kobenhavn", "B 1909 Odense", "B 1913 Odense", "BSG Chemie Leipzig", "Cork Hibernians", "Cork Celtic", "FC Reipas Lahti", "OPS Oulu", "DOS Utrecht", "KB Kobenhavn"]);
const HAS_LEAGUE = new Set(COMPETITIONS.map((c) => c.country));

/**
 * Places a club among those already stored for its country. A club nobody has seen yet is added under its own name.
 * Countries are never mixed, so Arsenal can't become Arsenal Tula.
 */
export function placeClub(db: Db, name: string, country: string, source: string, onNew?: (name: string, country: string) => void): number {
  const key = fold(name), known = db.prepare("SELECT team_id AS id FROM team_aliases WHERE country = ? AND alias = ?").get(country, key) as { id: number } | undefined;
  if (known) return known.id;
  const pool = db.prepare("SELECT id, name FROM teams WHERE country = ?").all(country) as { id: number; name: string }[];
  const own = SAME_CLUB[name] ?? name;
  // Where no league is stored the pool is only what these files added, so nothing short of the same name counts.
  const hit = OWN_CLUB.has(name) ? null : pool.find((p) => p.name === own) ?? (HAS_LEAGUE.has(country) ? matchTeam(own, pool) : pool.find((p) => similarity(own, p.name) === 1)) ?? null;
  const id = hit?.id ?? Number(db.prepare("INSERT INTO teams (country, name, display_name) VALUES (?, ?, ?)").run(country, own, tidy(displayName(own))).lastInsertRowid);
  if (!hit) onNew?.(name, country);
  db.prepare("INSERT OR IGNORE INTO team_aliases VALUES (?, ?, ?, ?)").run(country, key, id, source);
  return id;
}

export function saveCup(store: Store, run: Run, comp: string, season: string, list: CupMatch[], added: string[]): void {
  transaction(store.db, () => {
    for (const m of list) {
      const hc = countryOf(m.homeCode, m.home), ac = countryOf(m.awayCode, m.away);
      if (!hc || !ac) { run.rejected++; continue; }
      const note = (n: string, c: string) => added.push(`${n} (${c})`);
      const homeId = placeClub(store.db, m.home, hc, run.source, note), awayId = placeClub(store.db, m.away, ac, run.source, note);
      if (homeId === awayId) { run.rejected++; run.log("warn", `${m.home} and ${m.away} resolved to the same club`); continue; }
      store.upsertFixture(run, { competitionId: comp, season, date: m.date, kickoff: m.time ? zonedToUtc(m.date, m.time, "Europe/Paris") : null, homeId, awayId, hg: m.hg, ag: m.ag, hthg: m.hthg, htag: m.htag, round: m.round, ending: m.ending });
    }
  });
}
export function addCups(db: Db): void {
  for (const c of EUROPE) db.prepare("INSERT OR IGNORE INTO competitions VALUES (?, ?, 'Europe', 1, 1)").run(c.id, c.name);
}
export const seasonName = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

/** openfootball's European seasons. Finished seasons are fetched once. */
export async function syncEuropeanSeasons(store: Store, run: Run): Promise<void> {
  addCups(store.db);
  const now = seasonStartYear(new Date().toISOString().slice(0, 10)), added: string[] = [];
  for (const c of EUROPE) for (let y = c.from; y <= now; y++) {
    const season = seasonName(y);
    if (y < now - 1 && store.db.prepare("SELECT 1 FROM fixtures WHERE competition_id = ? AND season = ? LIMIT 1").get(c.id, season)) continue;
    let text: string;
    try { text = await fetchText(store.db, run.source, `https://raw.githubusercontent.com/openfootball/champions-league/master/${season}/${c.file}.txt`); }
    catch (err) { if (err instanceof HttpError && err.status === 404) { run.log("info", `${c.name} ${season}: not published yet`); continue; } throw err; }
    const { matches, skipped } = parseCupText(text, y);
    saveCup(store, run, c.id, season, matches, added);
    if (skipped.length) run.log("info", `${c.name} ${season}: left out ${skipped.length} awarded or cancelled`);
  }
  if (added.length) run.log("info", `${added.length} clubs added: ${added.join(", ")}`);
}

/** The archive stops being needed where openfootball starts, so no match is stored twice. */
export async function syncArchive(store: Store, run: Run): Promise<void> {
  addCups(store.db);
  const rows = parseArchive(await fetchText(store.db, run.source, "https://raw.githubusercontent.com/jalapic/engsoccerdata/master/data-raw/champs.csv")).filter((m) => m.season < 2011), added: string[] = [];
  for (const y of new Set(rows.map((r) => r.season))) saveCup(store, run, "EUR-CL", seasonName(y), rows.filter((r) => r.season === y), added);
  run.log("info", `${rows.length} European Cup and Champions League matches, 1955 to 2011`);
  if (added.length) run.log("info", `${added.length} clubs added: ${added.join(", ")}`);
}
