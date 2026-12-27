// Walks every match in date order and records what was known beforehand.
//
// Leakage rule: a match's features are computed for the whole calendar day before any result from
// that day is added to the state. Nothing later than the previous day can reach a prediction.
import type { Db } from "../db.ts";
import { COMPETITIONS } from "../registry.ts";
import { dcExpectation, fitDixonColes, type DcFit, type DcMatch, type DcPrior } from "./dixonColes.ts";

export interface Hyper {
  /** Days for a result to lose half its weight in the Dixon-Coles fit. */
  halfLife: number;
  /** Share of each result judged by shots rather than goals, where shots exist. */
  shotShare: number;
  eloK: number;
}
export const DEFAULT_HYPER: Hyper = { halfLife: 180, shotShare: 0.45, eloK: 20 };

export const FEATURES = [
  ["eloDiff", "strength"], ["logLh", "strength"], ["logLa", "strength"],
  ["ptsH5", "form"], ["ptsA5", "form"], ["ptsH10", "form"], ["ptsA10", "form"], ["ptsH15", "form"], ["ptsA15", "form"],
  ["gfH10", "goals"], ["gaH10", "goals"], ["gfA10", "goals"], ["gaA10", "goals"],
  ["sxgForH", "shots"], ["sxgAgH", "shots"], ["sxgForA", "shots"], ["sxgAgA", "shots"], ["shareH", "shots"], ["shareA", "shots"],
  ["finH", "finishing"], ["finA", "finishing"], ["keepH", "finishing"], ["keepA", "finishing"],
  ["homeGd", "venue"], ["awayGd", "venue"],
  ["cornH", "corners"], ["cornA", "corners"],
  ["restH", "schedule"], ["restA", "schedule"], ["busyH", "schedule"], ["busyA", "schedule"],
  ["h2h", "h2h"],
  ["tier", "context"], ["playedH", "context"], ["playedA", "context"], ["newH", "context"], ["newA", "context"], ["homeAdv", "context"],
] as const;
export const N_FEATURES = FEATURES.length;
export type FeatureGroup = (typeof FEATURES)[number][1];
export const F = Object.fromEntries(FEATURES.map(([n], i) => [n, i])) as Record<(typeof FEATURES)[number][0], number>;

export interface Row {
  id: number; comp: string; date: string; home: number; away: number;
  hg: number; ag: number; hthg: number; htag: number;
  /** 0 home win, 1 draw, 2 away win, -1 not played. */
  y: number;
  x: Float32Array;
  lh: number; la: number; sh: number; sa: number;
  /** Elo ratings before the match. */
  eloH: number; eloA: number;
  /** Matches with shot data among each side's last ten, and matches seen this window. */
  shotCover: number; depth: number;
}

interface Played { day: number; home: boolean; gf: number; ga: number; xf: number; xa: number; sf: number; sa: number; cf: number; ca: number }
interface RawMatch { id: number; comp: string; season: string; date: string; home: number; away: number; status: string; hg: number; ag: number; hthg: number | null; htag: number | null; hs: number | null; as: number | null; hst: number | null; ast: number | null; hc: number | null; ac: number | null }

const PROMOTED: DcPrior = { attack: 0.86, defence: 1.14 }, RELEGATED: DcPrior = { attack: 1.12, defence: 0.9 }, TYPICAL: DcPrior = { attack: 1, defence: 1 };
const WINDOW_DAYS = 3 * 365;

export function loadMatches(db: Db): RawMatch[] {
  const ids = COMPETITIONS.map((c) => `'${c.id}'`).join(",");
  return db.prepare(`SELECT f.id, f.competition_id AS comp, f.season, f.date, f.home_id AS home, f.away_id AS away, f.status, f.hg, f.ag, f.hthg, f.htag,
      s.hs, s."as" AS "as", s.hst, s.ast, s.hc, s.ac
    FROM fixtures f LEFT JOIN match_stats s ON s.fixture_id = f.id AND s.source = 'football-data-uk'
    WHERE f.competition_id IN (${ids}) ORDER BY f.date, f.id`).all() as unknown as RawMatch[];
}

/** The first date that produces a training row. Constants are fitted on earlier matches only. */
const FIRST_ROW = "2011-07-01";

/** Goals explained by shots on and off target, fitted before the first training row so nothing overlaps. */
export function fitShotValue(ms: RawMatch[]): { on: number; off: number } {
  let a = 0, b = 0, c = 0, p = 0, q = 0;
  for (const m of ms) {
    if (m.status !== "finished" || m.date >= FIRST_ROW || m.hst == null || m.hs == null || m.as == null || m.ast == null) continue;
    for (const [on, all, g] of [[m.hst, m.hs, m.hg], [m.ast, m.as, m.ag]]) {
      const off = all - on;
      a += on * on; b += on * off; c += off * off; p += on * g; q += off * g;
    }
  }
  const det = a * c - b * b;
  if (!(det > 0)) return { on: 0.3, off: 0.02 };
  return { on: (p * c - q * b) / det, off: Math.max(0, (a * q - b * p) / det) };
}

export interface Dataset { rows: Row[]; shotValue: { on: number; off: number }; elo: Map<number, number> }

/** `keepFrom` limits which matches come back as rows; earlier ones still build up the state. */
export function buildDataset(ms: RawMatch[], hyper: Hyper = DEFAULT_HYPER, keepFrom = FIRST_ROW, keepUntil = "9999"): Dataset {
  const shotValue = fitShotValue(ms);
  const tierOf = new Map(COMPETITIONS.map((c) => [c.id, c.tier]));
  const elo = new Map<number, number>();
  const hist = new Map<number, Played[]>();
  const meetings = new Map<string, { h: number; margin: number }[]>();
  const lastTier = new Map<number, { tier: number; season: string; prev: number | null }>();
  const seasonGames = new Map<string, number>();
  const dc = new Map<string, { list: DcMatch[]; fit?: DcFit; fitDay: number; fresh: number }>();
  const homeEdge = new Map<string, { sum: number; n: number }>();
  const rows: Row[] = [];
  const dayOf = (d: string) => Math.round(Date.parse(d) / 86_400_000);

  const prior = (tier: number) => (t: number): DcPrior => {
    const l = lastTier.get(t);
    if (!l || l.prev == null || l.tier !== tier) return TYPICAL;
    return l.prev > tier ? PROMOTED : l.prev < tier ? RELEGATED : TYPICAL;
  };

  for (let i = 0; i < ms.length; ) {
    const date = ms[i].date, day = dayOf(date);
    let j = i;
    while (j < ms.length && ms[j].date === date) j++;

    // Who is in which division is public before the match, so this may be updated first.
    for (let k = i; k < j; k++) for (const t of [ms[k].home, ms[k].away]) {
      const tier = tierOf.get(ms[k].comp)!, l = lastTier.get(t);
      if (!l) lastTier.set(t, { tier, season: ms[k].season, prev: null });
      else if (l.season !== ms[k].season) lastTier.set(t, { tier, season: ms[k].season, prev: l.tier });
      if (!elo.has(t)) elo.set(t, 1600 - 120 * (tier - 1));
    }

    if (date >= keepFrom && date <= keepUntil) for (let k = i; k < j; k++) {
      const m = ms[k], tier = tierOf.get(m.comp)!;
      const state = dc.get(m.comp);
      const p = prior(tier);
      if (!state || state.list.length < 60) continue; // no ratings worth using yet
      if (!state.fit || (day - state.fitDay >= 7 && state.fresh > 0)) {
        while (state.list.length && day - state.list[0].day > WINDOW_DAYS) state.list.shift();
        state.fit = fitDixonColes(state.list, day, hyper.halfLife, p, state.fit);
        state.fitDay = day; state.fresh = 0;
      }
      const e = dcExpectation(state.fit, m.home, m.away, p);
      const H = hist.get(m.home) ?? [], A = hist.get(m.away) ?? [];
      const x = new Float32Array(N_FEATURES).fill(NaN);
      const eH = elo.get(m.home)!, eA = elo.get(m.away)!;
      x[F.eloDiff] = (eH - eA) / 100; x[F.logLh] = Math.log(e.lh); x[F.logLa] = Math.log(e.la);
      const pts = (l: Played[], n: number) => { const s = l.slice(-n); return s.length < Math.min(3, n) ? NaN : s.reduce((t, g) => t + (g.gf > g.ga ? 3 : g.gf === g.ga ? 1 : 0), 0) / s.length; };
      x[F.ptsH5] = pts(H, 5); x[F.ptsA5] = pts(A, 5); x[F.ptsH10] = pts(H, 10); x[F.ptsA10] = pts(A, 10); x[F.ptsH15] = pts(H, 15); x[F.ptsA15] = pts(A, 15);
      const avg = (l: Played[], f: (g: Played) => number, min = 3) => { let s = 0, n = 0; for (const g of l) { const v = f(g); if (v === v) { s += v; n++; } } return n >= min ? s / n : NaN; };
      const H10 = H.slice(-10), A10 = A.slice(-10);
      x[F.gfH10] = avg(H10, (g) => g.gf); x[F.gaH10] = avg(H10, (g) => g.ga); x[F.gfA10] = avg(A10, (g) => g.gf); x[F.gaA10] = avg(A10, (g) => g.ga);
      x[F.sxgForH] = avg(H10, (g) => g.xf); x[F.sxgAgH] = avg(H10, (g) => g.xa); x[F.sxgForA] = avg(A10, (g) => g.xf); x[F.sxgAgA] = avg(A10, (g) => g.xa);
      x[F.shareH] = avg(H10, (g) => g.sf / (g.sf + g.sa)); x[F.shareA] = avg(A10, (g) => g.sf / (g.sf + g.sa));
      const H15 = H.slice(-15), A15 = A.slice(-15);
      x[F.finH] = avg(H15, (g) => g.gf - g.xf, 6); x[F.finA] = avg(A15, (g) => g.gf - g.xf, 6);
      x[F.keepH] = avg(H15, (g) => g.xa - g.ga, 6); x[F.keepA] = avg(A15, (g) => g.xa - g.ga, 6);
      x[F.homeGd] = avg(H.filter((g) => g.home).slice(-8), (g) => g.gf - g.ga); x[F.awayGd] = avg(A.filter((g) => !g.home).slice(-8), (g) => g.gf - g.ga);
      x[F.cornH] = avg(H10, (g) => g.cf - g.ca); x[F.cornA] = avg(A10, (g) => g.cf - g.ca);
      const rest = (l: Played[]) => (l.length ? Math.min(14, day - l[l.length - 1].day) : NaN);
      const busy = (l: Played[]) => l.filter((g) => day - g.day <= 14).length;
      x[F.restH] = rest(H); x[F.restA] = rest(A); x[F.busyH] = busy(H); x[F.busyA] = busy(A);
      const met = (meetings.get(pairKey(m.home, m.away)) ?? []).slice(-6);
      // Shrunk towards zero: six old meetings say little about today's teams.
      x[F.h2h] = met.reduce((s, g) => s + (g.h === m.home ? g.margin : -g.margin), 0) / (met.length + 4);
      const gH = seasonGames.get(`${m.comp}|${m.season}|${m.home}`) ?? 0, gA = seasonGames.get(`${m.comp}|${m.season}|${m.away}`) ?? 0;
      const lH = lastTier.get(m.home)!, lA = lastTier.get(m.away)!;
      const moved = (l: { tier: number; prev: number | null }) => (l.prev == null ? 0 : Math.sign(l.prev - l.tier));
      x[F.tier] = tier; x[F.playedH] = Math.min(gH, 20); x[F.playedA] = Math.min(gA, 20); x[F.newH] = moved(lH); x[F.newA] = moved(lA);
      x[F.homeAdv] = Math.log(state.fit.home / state.fit.away);
      const done = m.status === "finished";
      rows.push({
        id: m.id, comp: m.comp, date, home: m.home, away: m.away, hg: done ? m.hg : -1, ag: done ? m.ag : -1, hthg: m.hthg ?? -1, htag: m.htag ?? -1,
        y: !done ? -1 : m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2, x, lh: e.lh, la: e.la, sh: e.sh, sa: e.sa, eloH: eH, eloA: eA,
        shotCover: (H10.filter((g) => g.xf === g.xf).length + A10.filter((g) => g.xf === g.xf).length) / 20,
        depth: Math.min(H.length, A.length, 30),
      });
    }

    // Only now does the day's football become knowledge.
    for (let k = i; k < j; k++) {
      const m = ms[k];
      if (m.status !== "finished") continue;
      const shots = m.hs != null && m.hst != null && m.as != null && m.ast != null;
      const xh = shots ? shotValue.on * m.hst! + shotValue.off * (m.hs! - m.hst!) : NaN, xa = shots ? shotValue.on * m.ast! + shotValue.off * (m.as! - m.ast!) : NaN;
      push(hist, m.home, { day, home: true, gf: m.hg, ga: m.ag, xf: xh, xa, sf: shots ? m.hs! : NaN, sa: shots ? m.as! : NaN, cf: m.hc ?? NaN, ca: m.ac ?? NaN });
      push(hist, m.away, { day, home: false, gf: m.ag, ga: m.hg, xf: xa, xa: xh, sf: shots ? m.as! : NaN, sa: shots ? m.hs! : NaN, cf: m.ac ?? NaN, ca: m.hc ?? NaN });
      const key = pairKey(m.home, m.away), met = meetings.get(key) ?? [];
      met.push({ h: m.home, margin: m.hg - m.ag }); if (met.length > 8) met.shift(); meetings.set(key, met);
      for (const t of [m.home, m.away]) { const g = `${m.comp}|${m.season}|${t}`; seasonGames.set(g, (seasonGames.get(g) ?? 0) + 1); }

      const edge = homeEdge.get(m.comp) ?? { sum: 60 * 200, n: 200 };
      homeEdge.set(m.comp, edge);
      const eH = elo.get(m.home)!, eA = elo.get(m.away)!, adv = edge.sum / edge.n;
      const expected = 1 / (1 + Math.pow(10, -(eH + adv - eA) / 400));
      const score = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
      const margin = Math.abs(m.hg - m.ag), mult = margin <= 1 ? 1 : margin === 2 ? 1.4 : 1.6 + (margin - 3) * 0.12;
      const step = hyper.eloK * mult * (score - expected);
      elo.set(m.home, eH + step); elo.set(m.away, eA - step);
      edge.sum = edge.sum * 0.9995 + (adv + 40 * (score - expected)) * 1; edge.n = edge.n * 0.9995 + 1;

      const s = dc.get(m.comp) ?? { list: [], fitDay: 0, fresh: 0 };
      const mix = shots ? hyper.shotShare : 0;
      s.list.push({ h: m.home, a: m.away, yh: (1 - mix) * m.hg + (mix ? mix * xh : 0), ya: (1 - mix) * m.ag + (mix ? mix * xa : 0), day });
      s.fresh++;
      dc.set(m.comp, s);
    }
    i = j;
  }
  return { rows, shotValue, elo };
}

function push(map: Map<number, Played[]>, t: number, g: Played): void {
  const l = map.get(t) ?? [];
  l.push(g);
  if (l.length > 40) l.shift();
  map.set(t, l);
}
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
