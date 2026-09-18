// Builds src/data/fixtures-history.json for the backtester: exact gameweek
// numbers and results per season, from vaastav/Fantasy-Premier-League's
// public archive of the official FPL API responses for past seasons.
// Run with `npm run build:backtest-data`.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAW_BASE = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data";

// 2016-17 through 2018-19 aren't published with a full fixtures.csv in the
// source repo, so the backtester covers the seven seasons that are.
const SEASONS = [
  "2019-20",
  "2020-21",
  "2021-22",
  "2022-23",
  "2023-24",
  "2024-25",
  "2025-26",
];

// A minimal RFC4180-ish parser — several of these files embed a JSON blob
// (the `stats` column) with commas inside quotes, which a naive split(',')
// would misalign.
function parseCsvLine(line) {
  const cells = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const row = {};
    header.forEach((key, i) => (row[key] = cells[i]));
    return row;
  });
}

async function fetchCsv(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return parseCsv(await res.text());
}

async function main() {
  const seasons = [];

  for (const season of SEASONS) {
    try {
      const [teamRows, fixtureRows] = await Promise.all([
        fetchCsv(`${RAW_BASE}/${season}/teams.csv`),
        fetchCsv(`${RAW_BASE}/${season}/fixtures.csv`),
      ]);

      const teamNameById = new Map(teamRows.map((t) => [t.id, t.name]));

      const fixtures = fixtureRows
        .filter((f) => f.finished === "True" && f.team_h_score !== "" && f.event)
        .map((f) => ({
          id: Number(f.id),
          gw: Number(f.event),
          kickoff: f.kickoff_time || null,
          home: teamNameById.get(f.team_h) ?? f.team_h,
          away: teamNameById.get(f.team_a) ?? f.team_a,
          hg: Number(f.team_h_score),
          ag: Number(f.team_a_score),
        }))
        .filter((f) => f.kickoff && Number.isFinite(f.hg) && Number.isFinite(f.ag))
        .sort((a, b) => a.kickoff.localeCompare(b.kickoff));

      seasons.push({ season, fixtures });
      console.log(`${season}: ${fixtures.length} finished fixtures across ${new Set(fixtures.map((f) => f.gw)).size} gameweeks`);
    } catch (err) {
      console.warn(`skip ${season}: ${err.message}`);
    }
  }

  const out = { generatedAt: new Date().toISOString(), seasons };
  const outPath = path.join(__dirname, "..", "src", "data", "fixtures-history.json");
  await writeFile(outPath, JSON.stringify(out));
  console.log(`wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
