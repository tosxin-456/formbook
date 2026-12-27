// Names and dates: every provider spells clubs and writes times its own way.

const NOISE = new Set([
  "fc", "afc", "cf", "sc", "ac", "as", "ss", "ssc", "us", "sv", "vfl", "vfb", "tsg", "fsv", "bv", "rc", "rcd", "cd", "ud", "sd", "ca",
  "sbv", "gd", "cs", "sl", "fk", "calcio", "club", "de", "the", "1", "04", "05", "07", "09", "1846", "1899", "1900", "1901", "1907", "1909", "1910", "1913", "96", "98", "bsc", "spvgg", "kv", "krc", "ogc", "losc", "ea", "aj", "hsc", "stade", "futbol", "balompie", "football", "city", "town", "united", "sad",
]);

/** Lower-case, accent-free, punctuation-free. */
export function fold(raw: string): string {
  return raw
    .replace(/ß/g, "ss").replace(/ø/gi, "o").replace(/ł/gi, "l").replace(/ı/g, "i").replace(/æ/gi, "ae")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ").replace(/['’`.]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Full provider names whose short football-data.co.uk form can't be derived by rule. */
const KNOWN: Record<string, string> = {
  "manchester united": "Man United", "man utd": "Man United", "manchester city": "Man City", "spurs": "Tottenham", "tottenham hotspur": "Tottenham",
  "wolverhampton wanderers": "Wolves", "nottingham forest": "Nott'm Forest", "queens park rangers": "QPR", "west bromwich albion": "West Brom",
  "sheffield wednesday": "Sheffield Weds", "sheffield utd": "Sheffield United", "brighton and hove albion": "Brighton", "peterborough united": "Peterboro",
  "borussia monchengladbach": "M'gladbach", "borussia dortmund": "Dortmund", "bayer 04 leverkusen": "Leverkusen", "bayer leverkusen": "Leverkusen",
  "eintracht frankfurt": "Ein Frankfurt", "1 fc koln": "FC Koln", "fc bayern munchen": "Bayern Munich", "hamburger sv": "Hamburg",
  "sport club freiburg": "Freiburg", "fc st pauli": "St Pauli", "fc st pauli 1910": "St Pauli", "sc paderborn 07": "Paderborn", "sv 07 elversberg": "Elversberg",
  "hertha bsc": "Hertha", "hannover 96": "Hannover", "spvgg greuther furth": "Greuther Furth", "1 fc nurnberg": "Nurnberg", "sg dynamo dresden": "Dresden", "dynamo dresden": "Dresden",
  "athletic club": "Ath Bilbao", "atletico madrid": "Ath Madrid", "club atletico de madrid": "Ath Madrid", "club atletico madrid": "Ath Madrid", "atletico de madrid": "Ath Madrid", "real betis balompie": "Betis", "real betis": "Betis",
  "rcd espanyol de barcelona": "Espanol", "espanyol": "Espanol", "rayo vallecano de madrid": "Vallecano", "rayo vallecano": "Vallecano", "real sociedad de futbol": "Sociedad", "real sociedad": "Sociedad",
  "rc celta de vigo": "Celta", "celta vigo": "Celta", "rc deportivo la coruna": "La Coruna", "deportivo la coruna": "La Coruna", "rc deportivo de la coruna": "La Coruna", "real racing club de santander": "Santander", "racing santander": "Santander", "real racing club": "Santander",
  "fc internazionale milano": "Inter", "inter milan": "Inter", "hellas verona fc": "Verona", "ac milan": "Milan", "ssc napoli": "Napoli",
  "paris saint germain fc": "Paris SG", "paris saint germain": "Paris SG", "as saint etienne": "St Etienne", "gazelec ajaccio": "Ajaccio GFCO", "gfc ajaccio": "Ajaccio GFCO", "stade brestois 29": "Brest", "olympique de marseille": "Marseille", "olympique lyonnais": "Lyon", "stade rennais 1901": "Rennes", "stade rennais": "Rennes",
  "sporting clube de portugal": "Sp Lisbon", "sporting cp": "Sp Lisbon", "sporting clube de braga": "Sp Braga", "sc braga": "Sp Braga", "vitoria sc": "Guimaraes", "vitoria guimaraes": "Guimaraes", "vitoria sport clube": "Guimaraes", "sport lisboa e benfica": "Benfica", "academico de viseu fc": "Academico Viseu", "academico de viseu": "Academico Viseu",
  "deportivo de a coruna": "La Coruna", "amed": "Amedspor", "rapid vienna": "SK Rapid", "atletico mineiro": "Atletico-MG", "athletico paranaense": "Athletico-PR", "gimnasia y esgrima de la plata": "Gimnasia L.P.", "ofi": "OFI Crete",
  "psv": "PSV Eindhoven", "nec": "Nijmegen", "nec nijmegen": "Nijmegen", "afc ajax": "Ajax", "az": "AZ Alkmaar", "sparta rotterdam": "Sparta Rotterdam", "fortuna sittard": "For Sittard", "ado den haag": "Den Haag", "sc cambuur leeuwarden": "Cambuur", "willem ii tilburg": "Willem II", "feyenoord rotterdam": "Feyenoord",
};

const DISPLAY: Record<string, string> = {
  "Man United": "Manchester United", "Man City": "Manchester City", "Nott'm Forest": "Nottingham Forest", "Sheffield Weds": "Sheffield Wednesday", "Peterboro": "Peterborough",
  "M'gladbach": "Mönchengladbach", "Ein Frankfurt": "Frankfurt", "FC Koln": "Köln", "Ath Bilbao": "Athletic Club", "Ath Madrid": "Atlético Madrid", "Espanol": "Espanyol", "Vallecano": "Rayo Vallecano",
  "Sociedad": "Real Sociedad", "Celta": "Celta Vigo", "Betis": "Real Betis", "La Coruna": "Deportivo La Coruña", "Santander": "Racing Santander", "Paris SG": "Paris Saint-Germain", "St Etienne": "Saint-Étienne",
  "Sp Lisbon": "Sporting CP", "Sp Braga": "Braga", "Sp Gijon": "Sporting Gijón", "Guimaraes": "Vitória Guimarães", "Nijmegen": "NEC Nijmegen", "For Sittard": "Fortuna Sittard", "Den Haag": "ADO Den Haag", "Dresden": "Dynamo Dresden", "Nurnberg": "Nürnberg", "Greuther Furth": "Greuther Fürth", "Hertha": "Hertha Berlin", "St Pauli": "St. Pauli",
  "Buyuksehyr": "Başakşehir", "Fenerbahce": "Fenerbahçe", "Besiktas": "Beşiktaş", "Waregem": "Zulte Waregem", "St. Gilloise": "Union SG", "St Truiden": "Sint-Truiden", "Oud-Heverlee Leuven": "OH Leuven", "Inter": "Inter Milan", "Milan": "AC Milan",
};

const BY_DISPLAY = new Map(Object.entries(DISPLAY).map(([short, full]) => [fold(full), short]));

export function displayName(name: string): string {
  return DISPLAY[name] ?? name;
}

export function knownName(raw: string): string | null {
  const full = fold(raw);
  return KNOWN[full] ?? KNOWN[full.split(" ").filter((t) => t !== "fc" && t !== "afc").join(" ")] ?? BY_DISPLAY.get(full) ?? null;
}

function tokens(raw: string): string[] {
  const all = fold(raw).split(" ");
  const core = all.filter((t) => !NOISE.has(t));
  return core.length ? core : all;
}

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) out.set(s.slice(i, i + 2), (out.get(s.slice(i, i + 2)) ?? 0) + 1);
  return out;
}

/** 0..1. Exact core tokens score 1; otherwise Dice overlap of letter pairs. */
export function similarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  const sa = ta.join(""), sb = tb.join("");
  if (sa === sb) return 1;
  const small = ta.length <= tb.length ? ta : tb, large = small === ta ? tb : ta;
  if (small.join("").length >= 4 && small.every((t) => large.includes(t))) return 0.95;
  const ba = bigrams(sa), bb = bigrams(sb);
  let shared = 0;
  for (const [k, n] of ba) shared += Math.min(n, bb.get(k) ?? 0);
  return (2 * shared) / Math.max(1, sa.length + sb.length - 2);
}

/**
 * Finds the one candidate a provider's name refers to. Returns null when nothing is close enough
 * or when two candidates are about equally close: an unmatched team is reported, never guessed.
 */
export function matchTeam<T extends { name: string }>(raw: string, candidates: T[]): T | null {
  const known = knownName(raw);
  if (known) {
    const hit = candidates.find((c) => c.name === known);
    if (hit) return hit;
  }
  const plain = (n: string) => fold(n).split(" ").filter((t) => !["fc", "afc", "cf"].includes(t)).join(" ");
  const folded = plain(raw);
  const exact = candidates.find((c) => plain(c.name) === folded);
  if (exact) return exact;
  const scored = candidates.map((c) => ({ c, s: similarity(raw, c.name) })).sort((x, y) => y.s - x.s);
  if (!scored.length || scored[0].s < 0.72) return null;
  if (scored[1] && scored[0].s - scored[1].s < 0.08) return null;
  return scored[0].c;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Turns a wall-clock time in a named timezone into a UTC ISO string. */
export function zonedToUtc(date: string, time: string, tz: string): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const wall = Date.parse(`${date}T${m[1].padStart(2, "0")}:${m[2]}:00Z`);
  if (Number.isNaN(wall)) return null;
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    formatters.set(tz, f);
  }
  const shown = (t: number) => {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  };
  let utc = wall - (shown(wall) - wall);
  utc += wall - shown(utc);
  return new Date(utc).toISOString();
}

/** Accepts 14/08/93, 14/08/2026 and 2026-08-14. Returns null for anything that isn't a real date. */
export function parseDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  const uk = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]];
  else if (uk) [d, m, y] = [+uk[1], +uk[2], +uk[3]];
  else return null;
  if (y < 100) y += y >= 70 ? 1900 : 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

/** "9394" -> "1993-94", "2025/2026" -> "2025-26", "2026" -> "2026". */
export function normaliseSeason(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}$/.test(s) && !/^(19|20)\d{2}$/.test(s)) return seasonFromCode(s);
  const long = /^(\d{4})\s*[/-]\s*(\d{4}|\d{2})$/.exec(s);
  return long ? `${long[1]}-${long[2].slice(-2)}` : s;
}
export function seasonFromCode(code: string): string {
  const a = +code.slice(0, 2);
  return `${a >= 70 ? 1900 + a : 2000 + a}-${code.slice(2)}`;
}
export function seasonCode(startYear: number): string {
  return `${String(startYear % 100).padStart(2, "0")}${String((startYear + 1) % 100).padStart(2, "0")}`;
}
/** European seasons roll over in July. */
export function seasonStartYear(date: string): number {
  const y = +date.slice(0, 4);
  return +date.slice(5, 7) >= 7 ? y : y - 1;
}
export function splitSeason(date: string): string {
  const y = seasonStartYear(date);
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** Providers name positions differently ("Left Wing Back", "Offence", "Attacker"); the app uses four groups. */
export function positionGroup(raw: string | null | undefined): "GKP" | "DEF" | "MID" | "FWD" | null {
  if (!raw) return null;
  if (/keeper/i.test(raw)) return "GKP";
  if (/back|defen[cs]e|defender/i.test(raw)) return "DEF";
  if (/midfield/i.test(raw)) return "MID";
  if (/wing|forward|strik|attack|offen[cs]e/i.test(raw)) return "FWD";
  return null;
}
