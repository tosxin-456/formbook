// Regenerates src/data/history.json from football-data.co.uk's free historical
// results archive. Run with `npm run build:data`. Not called at request time —
// the app reads the committed JSON so predictions don't depend on scraping
// working in production.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Ten most recent completed Premier League seasons.
const SEASONS = [
  "1617",
  "1718",
  "1819",
  "1920",
  "2021",
  "2122",
  "2223",
  "2324",
  "2425",
  "2526",
];

function seasonLabel(code) {
  return `20${code.slice(0, 2)}-${code.slice(2)}`;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = lines[0].split(",");
  const idx = (name) => header.indexOf(name);
  const cols = {
    date: idx("Date"),
    home: idx("HomeTeam"),
    away: idx("AwayTeam"),
    fthg: idx("FTHG"),
    ftag: idx("FTAG"),
    hs: idx("HS"),
    as: idx("AS"),
    hst: idx("HST"),
    ast: idx("AST"),
    hc: idx("HC"),
    ac: idx("AC"),
  };

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(",");
    const home = cells[cols.home];
    const away = cells[cols.away];
    const fthg = Number(cells[cols.fthg]);
    const ftag = Number(cells[cols.ftag]);
    if (!home || !away || Number.isNaN(fthg) || Number.isNaN(ftag)) continue;

    rows.push({
      date: normalizeDate(cells[cols.date]),
      home,
      away,
      hg: fthg,
      ag: ftag,
      hs: numOrNull(cells[cols.hs]),
      as: numOrNull(cells[cols.as]),
      hst: numOrNull(cells[cols.hst]),
      ast: numOrNull(cells[cols.ast]),
      hc: numOrNull(cells[cols.hc]),
      ac: numOrNull(cells[cols.ac]),
    });
  }
  return rows;
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeDate(raw) {
  if (!raw) return null;
  const [d, m, y] = raw.split("/");
  if (!d || !m || !y) return null;
  const year = y.length === 2 ? `20${y}` : y;
  return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

async function main() {
  const seasons = [];

  for (const code of SEASONS) {
    const url = `https://www.football-data.co.uk/mmz4281/${code}/E0.csv`;
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`skip ${code}: HTTP ${res.status}`);
      continue;
    }
    const text = await res.text();
    const matches = parseCsv(text);
    seasons.push({ season: seasonLabel(code), matches });
    console.log(`${seasonLabel(code)}: ${matches.length} matches`);
  }

  const teams = new Set();
  for (const s of seasons) {
    for (const m of s.matches) {
      teams.add(m.home);
      teams.add(m.away);
    }
  }

  const out = {
    generatedAt: new Date().toISOString(),
    competition: "Premier League",
    teams: [...teams].sort(),
    seasons,
  };

  const outPath = path.join(__dirname, "..", "src", "data", "history.json");
  await writeFile(outPath, JSON.stringify(out));
  console.log(`wrote ${outPath} (${seasons.reduce((n, s) => n + s.matches.length, 0)} matches)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
