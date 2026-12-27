import { createHash } from "node:crypto";
import { transaction } from "../db.ts";
import { int, parseCsv, price } from "../csv.ts";
import { fetchText, HttpError, pool } from "../http.ts";
import { normaliseSeason, parseDate, seasonCode, seasonFromCode, seasonStartYear, splitSeason, zonedToUtc } from "../normalise.ts";
import { COMPETITIONS, type Competition } from "../registry.ts";
import type { Run, Store } from "../store.ts";

const SOURCE = "football-data-uk";
const BASE = "https://www.football-data.co.uk";
const FIRST_SEASON = 1993;
type Row = Record<string, string>;

const goals = (v: string | undefined) => int(v, 40);

/** Column prefixes for the prices worth keeping: the market average, the best price, and two reference books. */
const BOOKS = [["average", "Avg"], ["best", "Max"], ["bet365", "B365"], ["pinnacle", "PS"], ["betfair-exchange", "BFE"]] as const;

function saveOdds(store: Store, fixtureId: number, r: Row, capturedAt: string | null): void {
  const put = store.db.prepare("INSERT OR REPLACE INTO odds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [book, p] of BOOKS) {
    for (const [phase, c] of [["pre", ""], ["close", "C"]] as const) {
      const h = price(r[`${p}${c}H`]), d = price(r[`${p}${c}D`]), a = price(r[`${p}${c}A`]);
      if (h && d && a) put.run(fixtureId, SOURCE, book, phase, "1x2", h, d, a, capturedAt);
      const q = p === "PS" ? "P" : p;
      const o = price(r[`${q}${c}>2.5`]), u = price(r[`${q}${c}<2.5`]);
      if (o && u) put.run(fixtureId, SOURCE, book, phase, "ou2.5", o, null, u, capturedAt);
    }
  }
  // Before 2019-20 the averages came from Betbrain under other names.
  const h = price(r.BbAvH), d = price(r.BbAvD), a = price(r.BbAvA);
  if (h && d && a) put.run(fixtureId, SOURCE, "average", "pre", "1x2", h, d, a, capturedAt);
  const o = price(r["BbAv>2.5"]), u = price(r["BbAv<2.5"]);
  if (o && u) put.run(fixtureId, SOURCE, "average", "pre", "ou2.5", o, null, u, capturedAt);
}

function saveStats(store: Store, id: number, r: Row): void {
  const v = [int(r.HS), int(r.AS), int(r.HST), int(r.AST), int(r.HF), int(r.AF), int(r.HC), int(r.AC), int(r.HY), int(r.AY), int(r.HR), int(r.AR)];
  // Shots on target can't exceed shots: such a row is a typing error at the source, so its shots are dropped.
  if ((v[0] != null && v[2] != null && v[2] > v[0]) || (v[1] != null && v[3] != null && v[3] > v[1])) v[0] = v[1] = v[2] = v[3] = null;
  if (v.some((x) => x != null)) store.db.prepare("INSERT OR REPLACE INTO match_stats VALUES (?, ?, ?,?,?,?,?,?,?,?,?,?,?,?)").run(id, SOURCE, ...v);
  const hx = Number(r.HxG), ax = Number(r.AxG);
  if (r.HxG && r.AxG && hx >= 0 && hx < 12 && ax >= 0 && ax < 12) store.db.prepare("INSERT OR REPLACE INTO match_xg VALUES (?, ?, 'provider-post-match', ?, ?)").run(id, SOURCE, hx, ax);
}

function importRow(store: Store, run: Run, comp: Competition, season: string, r: Row, capturedAt: string | null): boolean {
  const date = parseDate(r.Date);
  const home = r.HomeTeam || r.Home || r.HT, away = r.AwayTeam || r.Away || r.AT;
  if (!date || !home || !away || home === away) return false;
  const hg = goals(r.FTHG ?? r.HG), ag = goals(r.FTAG ?? r.AG);
  let ht = goals(r.HTHG), at = goals(r.HTAG);
  if (ht != null && at != null && hg != null && ag != null && (ht > hg || at > ag)) ht = at = null;
  const id = store.upsertFixture(run, {
    competitionId: comp.id, season, date,
    kickoff: r.Time ? zonedToUtc(date, r.Time, "Europe/London") : null,
    homeId: store.canonicalTeam(comp.country, home, SOURCE), awayId: store.canonicalTeam(comp.country, away, SOURCE),
    hg, ag, hthg: ht, htag: at, referee: r.Referee || null,
  });
  saveStats(store, id, r);
  saveOdds(store, id, r, capturedAt);
  return true;
}

function importFile(store: Store, run: Run, url: string, text: string, handle: (r: Row) => boolean): void {
  const sha = createHash("sha256").update(text).digest("hex");
  const prev = store.db.prepare("SELECT sha FROM raw_files WHERE url = ?").get(url) as { sha: string } | undefined;
  if (prev?.sha === sha) return;
  const rows = parseCsv(text);
  let bad = 0;
  transaction(store.db, () => {
    for (const r of rows) if (!handle(r)) bad++;
    store.db.prepare("INSERT OR REPLACE INTO raw_files VALUES (?, ?, ?, ?, ?, ?, ?)").run(url, SOURCE, sha, text.length, rows.length - bad, bad, new Date().toISOString());
  });
  run.rejected += bad;
  if (bad) run.log("warn", `${url.slice(BASE.length)}: ${bad} of ${rows.length} rows had no usable date or teams`);
}

export async function syncFootballDataUk(store: Store, run: Run, job: string, since = FIRST_SEASON): Promise<void> {
  const current = seasonStartYear(new Date().toISOString().slice(0, 10));
  const divisions = COMPETITIONS.filter((c) => c.fdKind === "division");
  const files: { url: string; fresh: boolean; go: (text: string) => void }[] = [];

  for (let y = job === "backfill" ? since : current; y <= current; y++) {
    for (const comp of divisions) {
      const code = seasonCode(y), url = `${BASE}/mmz4281/${code}/${comp.fd}.csv`;
      files.push({ url, fresh: y === current, go: (t) => importFile(store, run, url, t, (r) => (r.Div !== comp.fd ? false : importRow(store, run, comp, seasonFromCode(code), r, null))) });
    }
  }
  for (const comp of COMPETITIONS.filter((c) => c.fdKind === "country")) {
    const url = `${BASE}/new/${comp.fd}.csv`;
    files.push({ url, fresh: true, go: (t) => importFile(store, run, url, t, (r) => (r.Season ? importRow(store, run, comp, normaliseSeason(r.Season), r, null) : false)) });
  }

  const seen = new Set((store.db.prepare("SELECT url FROM raw_files").all() as { url: string }[]).map((r) => r.url));
  const todo = files.filter((f) => f.fresh || !seen.has(f.url));
  run.log("info", `${todo.length} files to read, ${files.length - todo.length} past seasons already stored`);
  await pool(todo, 4, async (f) => {
    try {
      f.go(await fetchText(store.db, SOURCE, f.url, { gapMs: 60 }));
    } catch (err) {
      // The site doesn't publish every division for every season.
      if (err instanceof HttpError && (err.status === 404 || err.status === 300)) {
        store.db.prepare("INSERT OR REPLACE INTO raw_files VALUES (?, ?, 'missing', 0, 0, 0, ?)").run(f.url, SOURCE, new Date().toISOString());
        return;
      }
      run.failed++;
      run.log("error", err instanceof Error ? err.message : String(err));
    }
  });

  await syncUpcoming(store, run);
  // Seasons that existed before a division joined the archive are answered with some other page.
  run.log("info", `${run.read} rows read, ${run.inserted} new fixtures, ${run.updated} updated`);
}

async function syncUpcoming(store: Store, run: Run): Promise<void> {
  const now = new Date().toISOString();
  const main = parseCsv(await fetchText(store.db, SOURCE, `${BASE}/fixtures.csv`));
  const other = parseCsv(await fetchText(store.db, SOURCE, `${BASE}/new_league_fixtures.csv`));
  transaction(store.db, () => {
    for (const r of main) {
      const comp = COMPETITIONS.find((c) => c.fd === r.Div), date = parseDate(r.Date);
      if (!comp || !date || !importRow(store, run, comp, splitSeason(date), r, now)) run.rejected++;
    }
    for (const r of other) {
      const comp = COMPETITIONS.find((c) => c.country === r.Country && c.fdKind === "country"), date = parseDate(r.Date);
      const season = comp && date ? (store.db.prepare("SELECT season FROM fixtures WHERE competition_id = ? ORDER BY date DESC LIMIT 1").get(comp.id) as { season: string } | undefined)?.season : undefined;
      if (!comp || !season || !importRow(store, run, comp, season, r, now)) run.rejected++;
    }
  });
}
