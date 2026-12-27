// Rates every club's attack and defence on one scale, so clubs that never share a league can still be compared.
//
// After each match both sides move a little towards what the score suggested. Leagues only meet in European
// cups, so those matches also move the whole country: when Spanish clubs keep beating Italian ones, every
// Spanish club gains. The league match model is separate and doesn't use any of this.
import { transaction, type Db } from "../db.ts";
import { renamed } from "../clubs.ts";
import { outcomes, scoreMatrix } from "./markets.ts";

export interface RatingMatch { date: string; home: number; away: number; hc: string; ac: string; comp: string; tier: number; hg: number; ag: number; neutral: boolean }
export interface RatingHyper { k: number; kEurope: number; kCountry: number; tierGap: number }
// Chosen on matches from 2000 to 2018. Everything after that was kept back for the published check.
export const RATING_HYPER: RatingHyper = { k: 0.02, kEurope: 0.02, kCountry: 0.01, tierGap: 0.25 };
/** Correlation between the two scores, and the edge from playing at home, in log goals. */
const RHO = -0.05, HOME = 0.24, START = "1993-07-01";

interface Club { country: string; attack: number; defence: number; n: number; last: string }
export interface ClubState { clubs: Map<number, Club>; countries: Map<string, number>; base: number }
export interface RatingRow { team: number; date: string; attack: number; defence: number; matches: number; last: string }

export const isEurope = (comp: string) => comp.startsWith("EUR-");
export function expectedGoals(h: { attack: number; defence: number }, a: { attack: number; defence: number }, base: number, neutral: boolean): [number, number] {
  const edge = neutral ? 0 : HOME / 2;
  return [Math.exp(base + edge + h.attack - a.defence), Math.exp(base - edge + a.attack - h.defence)].map((x) => Math.min(6, Math.max(0.1, x))) as [number, number];
}
export const resultChances = (lh: number, la: number) => outcomes(scoreMatrix(lh, la, RHO));

/** Plays through every match in date order. `see` gets each match's forecast before the result is used. */
export function rateClubs(matches: RatingMatch[], hyper = RATING_HYPER, see?: (m: RatingMatch, goals: [number, number], known: number) => void, snapshots?: RatingRow[]): ClubState {
  const s: ClubState = { clubs: new Map(), countries: new Map(), base: Math.log(1.32) };
  const levels = new Map<string, number>();
  let next = "";
  const club = (id: number, country: string, tier: number) => {
    let c = s.clubs.get(id);
    if (!c) { c = { country, attack: -hyper.tierGap * (tier - 1), defence: -hyper.tierGap * (tier - 1), n: 0, last: "" }; s.clubs.set(id, c); }
    return c;
  };
  const total = (c: Club) => { const o = s.countries.get(c.country) ?? 0; return { attack: c.attack + o, defence: c.defence + o }; };
  const snap = (date: string) => { for (const [team, c] of s.clubs) if (c.last > `${+date.slice(0, 4) - 1}${date.slice(4)}`) snapshots!.push({ team, date, ...total(c), matches: c.n, last: c.last }); };
  for (const m of matches) {
    if (snapshots) { if (next && m.date >= next) { snap(next); next = `${+next.slice(0, 4) + 1}-07-01`; } else if (!next) next = `${+m.date.slice(0, 4) + 1}-07-01`; }
    const h = club(m.home, m.hc, m.tier), a = club(m.away, m.ac, m.tier), eu = isEurope(m.comp);
    // Some leagues simply have more goals. That is kept as the league's own level, not credited to its attacks.
    const base = levels.get(m.comp) ?? s.base, [lh, la] = expectedGoals(total(h), total(a), base, m.neutral);
    see?.(m, [lh, la], Math.min(h.n, a.n));
    // Beating a side 6-0 says little more than beating it 4-0.
    const eh = Math.min(m.hg, 5) - lh, ea = Math.min(m.ag, 5) - la, k = eu ? hyper.kEurope : hyper.k;
    const kh = k * (1 + 4 / (1 + h.n / 6)), ka = k * (1 + 4 / (1 + a.n / 6));
    h.attack += kh * eh; a.defence -= ka * eh; a.attack += ka * ea; h.defence -= kh * ea;
    h.n++; a.n++; h.last = a.last = m.date;
    levels.set(m.comp, base + 0.0015 * (eh + ea));
    if (eu && m.hc !== m.ac) {
      const step = (hyper.kCountry * (eh - ea)) / 2;
      s.countries.set(m.hc, (s.countries.get(m.hc) ?? 0) + step); s.countries.set(m.ac, (s.countries.get(m.ac) ?? 0) - step);
    }
  }
  if (snapshots && matches.length) snap(matches[matches.length - 1].date);
  // What a neutral reader wants to know: goals against an average European opponent.
  s.base = levels.get("EUR-CL") ?? s.base;
  return s;
}

export function loadRatingMatches(db: Db): RatingMatch[] {
  const same = renamed(db);
  return (db.prepare(`SELECT f.date, f.home_id AS home, f.away_id AS away, h.country AS hc, a.country AS ac, f.competition_id AS comp, c.tier, f.hg, f.ag, f.round = 'Final' AS neutral
    FROM fixtures f JOIN competitions c ON c.id = f.competition_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    WHERE f.status = 'finished' AND c.country <> 'International' AND f.date >= ? ORDER BY f.date, f.id`).all(START) as unknown as RatingMatch[])
    .map((m) => ({ ...m, home: same.get(m.home) ?? m.home, away: same.get(m.away) ?? m.away, neutral: !!m.neutral }));
}

export interface RatingReport { from: string; matches: number; logLoss: number; accuracy: number; baseLogLoss: number; baseAccuracy: number; noCountryLogLoss: number; base: number; updated: string }
/** Scores forecasts of cup matches between countries, made before each one was played. */
export function scoreCups(matches: RatingMatch[], hyper: RatingHyper, from: string, to = "9999"): { n: number; logLoss: number; accuracy: number } {
  let n = 0, ll = 0, right = 0;
  rateClubs(matches, hyper, (m, [lh, la], known) => {
    if (!isEurope(m.comp) || m.hc === m.ac || m.date < from || m.date >= to || known < 10) return;
    const p = resultChances(lh, la), y = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
    n++; ll -= Math.log(Math.max(1e-9, p[y])); if (p.indexOf(Math.max(...p)) === y) right++;
  });
  return { n, logLoss: ll / n, accuracy: right / n };
}

export function saveClubRatings(db: Db): RatingReport {
  const ms = loadRatingMatches(db), rows: RatingRow[] = [], from = "2018-07-01", s = rateClubs(ms, RATING_HYPER, undefined, rows);
  const test = scoreCups(ms, RATING_HYPER, from), flat = scoreCups(ms, { ...RATING_HYPER, kCountry: 0 }, from);
  const cups = ms.filter((m) => isEurope(m.comp) && m.hc !== m.ac), share = (l: RatingMatch[]) => [l.filter((m) => m.hg > m.ag).length, l.filter((m) => m.hg === m.ag).length, l.filter((m) => m.hg < m.ag).length].map((x) => x / l.length);
  const before = share(cups.filter((m) => m.date < from)), after = share(cups.filter((m) => m.date >= from));
  const report: RatingReport = { from, matches: test.n, logLoss: test.logLoss, accuracy: test.accuracy, baseLogLoss: -after.reduce((t, p, i) => t + p * Math.log(before[i]), 0), baseAccuracy: after[0], noCountryLogLoss: flat.logLoss, base: s.base, updated: ms[ms.length - 1]?.date ?? "" };
  transaction(db, () => {
    db.exec("DELETE FROM club_ratings");
    const ins = db.prepare("INSERT OR REPLACE INTO club_ratings VALUES (?, ?, ?, ?, ?, ?)");
    for (const r of rows) ins.run(r.team, r.date, r.attack, r.defence, r.matches, r.last);
    db.prepare("INSERT OR REPLACE INTO club_rating_report VALUES (1, ?)").run(JSON.stringify(report));
  });
  return report;
}
