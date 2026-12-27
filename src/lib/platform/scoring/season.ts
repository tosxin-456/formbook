// Estimates how well a player is doing this season from the little that is recorded everywhere: league and Champions
// League goals, games played, and how strong his club is. It learns from 2015-16, the one season where those simple
// records and a full count of every action both exist, by predicting the full position score from the simple records.
import type { Db } from "../db.ts";
import { all, one, untilNextImport } from "../queries.ts";
import { getEntries, getModel } from "./data.ts";
import { correlation } from "./engine.ts";
import { MODELS, modelOf, type Model } from "./metrics.ts";
import type { Role } from "../squadRoles.ts";

export interface SeasonRecord { comp: string; team: number; clubGames: number; apps: number; goals: number; cupApps: number; cupGoals: number; cup: string | null }
/** `match` is how closely estimates followed the full score in a league the model wasn't trained on: 1 is perfect, 0 is no better than a guess. */
export interface SeasonModel { weights: Record<Model, number[]>; match: Record<Model, number>; players: number;
  /** The same idea with tackles, recoveries, expected assists and so on, for a league whose feed counts them. */
  full: { weights: Record<Model, number[]>; match: Record<Model, number> } }

const BIG = ["ENG1", "ESP1", "ITA1", "FRA1"];
/** Goalkeepers don't score, and in testing goals told us nothing about centre-backs. */
const NO_GOALS: Model[] = ["GK", "CB"];
interface Strength { club: Map<number, { attack: number; defence: number }>; league: Map<string, number> }

/** Club ratings on one date, measured from the average of the four leagues the model learnt on so that seasons can be compared. */
function strengths(date: string, season: string | null): Strength {
  const rows = all<{ team: number; attack: number; defence: number }>("SELECT team_id AS team, attack, defence FROM club_ratings WHERE date = ?", date), by = new Map(rows.map((r) => [r.team, r]));
  const members = all<{ comp: string; team: number }>("SELECT DISTINCT f.competition_id AS comp, t.id AS team FROM fixtures f JOIN competitions c ON c.id = f.competition_id JOIN teams t ON t.id IN (f.home_id, f.away_id) WHERE c.tier = 1 AND c.country <> 'International' AND f.season = COALESCE(?, (SELECT max(season) FROM fixtures g WHERE g.competition_id = f.competition_id))", season);
  const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), base = members.flatMap((m) => (BIG.includes(m.comp) && by.has(m.team) ? [by.get(m.team)!] : []));
  const a0 = mean(base.map((r) => r.attack)), d0 = mean(base.map((r) => r.defence)), club = new Map(rows.map((r) => [r.team, { attack: r.attack - a0, defence: r.defence - d0 }]));
  const groups = new Map<string, number[]>();
  for (const m of members) if (club.has(m.team)) groups.set(m.comp, [...(groups.get(m.comp) ?? []), club.get(m.team)!.defence]);
  return { club, league: new Map([...groups].map(([c, l]) => [c, mean(l)])) };
}

/** A goal counts for more against better defences. The rate is what he would score against an average big-league side. */
export const fairGoals = (goals: { n: number; defence: number }[], games: number): number => (games > 0 ? goals.reduce((s, g) => s + g.n * Math.exp(g.defence), 0) / games : 0);
const inputs = (m: Model, fair: number, share: number, club: { attack: number; defence: number }) => [1, NO_GOALS.includes(m) ? 0 : fair, Math.min(1, share), club.attack, club.defence];
const value = (w: number[], x: number[]) => w.reduce((s, k, i) => s + k * x[i], 0);

/** Least squares, with a light pull towards nought so that a small group can't give wild weights. */
export function fit(rows: { x: number[]; y: number }[], pull = 0.5): number[] {
  const n = rows[0].x.length, a = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => rows.reduce((s, r) => s + r.x[i] * (j < n ? r.x[j] : r.y), 0) + (i === j && i ? pull : 0)));
  for (let i = 0; i < n; i++) {
    const p = a.map((r, k) => [k, Math.abs(r[i])]).slice(i).sort((x, y) => y[1] - x[1])[0][0];
    [a[i], a[p]] = [a[p], a[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = a[r][i] / a[i][i]; for (let c = i; c <= n; c++) a[r][c] -= f * a[i][c]; }
  }
  return a.map((r, i) => r[n] / r[i]);
}

/** The saved training for the current weights, or a fresh one. Null until the 2015-16 season has been imported. */
export const getSeasonModel = (): SeasonModel | null => untilNextImport(`season model ${getModel().id}`, () => {
  const saved = one<{ report: string }>("SELECT report FROM season_models WHERE score_model = ? ORDER BY id DESC LIMIT 1", getModel().id);
  const m = saved ? (JSON.parse(saved.report) as SeasonModel) : null;
  return m?.full ? m : train();
});
/** Trains again and keeps the result beside the earlier ones. */
export function saveSeasonModel(db: Db): SeasonModel | null {
  const m = train();
  if (m) db.prepare("INSERT INTO season_models (created_at, score_model, report) VALUES (?, ?, ?)").run(new Date().toISOString(), getModel().id, JSON.stringify(m));
  return m;
}

function train(): SeasonModel | null {
  const date = "2016-07-01", s = strengths(date, "2015-16"), people = getEntries("2015-16").filter((e) => e.primary && e.scored.score != null && s.club.has(e.clubs[0]?.id));
  if (people.length < 400) return null;
  const weights = {} as SeasonModel["weights"], match = {} as SeasonModel["match"], full = { weights: {}, match: {} } as SeasonModel["full"];
  for (const { id } of MODELS) {
    const rows = people.filter((e) => e.model === id).map((e) => ({ comp: e.comp, y: e.scored.score!, x: inputs(id, fairGoals([{ n: e.totals.counts.goals ?? 0, defence: s.league.get(e.comp) ?? 0 }], e.games), e.games / 38, s.club.get(e.clubs[0].id)!) }));
    if (rows.length < 20) return null;
    const test = (l: { comp: string; x: number[]; y: number }[], pull: number) => { const seen = BIG.flatMap((c) => { const w = fit(l.filter((r) => r.comp !== c), pull); return l.filter((r) => r.comp === c).map((r) => ({ y: r.y, p: value(w, r.x) })); }); return correlation(seen.map((r) => r.p), seen.map((r) => r.y)); };
    weights[id] = fit(rows); match[id] = test(rows, 0.5);
    const group = people.filter((e) => e.model === id), xs = fullInputs(group.map((e) => { const c = e.totals.counts, per: Record<string, number> = { ...(c as Record<string, number>), cbi: (c.clearances ?? 0) + (c.blocks ?? 0) + (c.interceptions ?? 0) }; return { share: e.starts / 38, club: s.club.get(e.clubs[0].id)!, seen: looksAt(id).map((k) => ((per[k] ?? 0) / e.minutes) * 90) }; }));
    const more = group.map((e, i) => ({ comp: e.comp, x: xs[i], y: e.scored.score! }));
    full.weights[id] = fit(more, 2); full.match[id] = test(more, 2);
  }
  return { weights, match, players: people.length, full };
}

/** Estimates for this season, or null for a player whose club has no rating. */
export function seasonEstimator(cups: Map<string, Set<number>>): ((role: Role, r: SeasonRecord) => number | null) | null {
  const model = getSeasonModel(), date = all<{ d: string | null }>("SELECT max(date) AS d FROM club_ratings")[0]?.d;
  if (!model || !date) return null;
  const s = untilNextImport("strengths now", () => strengths(date, null)), cupDefence = new Map([...cups].map(([name, teams]) => { const l = [...teams].flatMap((t) => (s.club.has(t) ? [s.club.get(t)!.defence] : [])); return [name, l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0]; }));
  return (role, r) => {
    const club = s.club.get(r.team), league = s.league.get(r.comp), m = modelOf(role);
    if (!club || league == null || !r.clubGames) return null;
    const x = inputs(m, fairGoals([{ n: r.goals, defence: league }, { n: r.cupGoals, defence: cupDefence.get(r.cup ?? "") ?? league }], r.apps + r.cupApps), r.apps / r.clubGames, club);
    return Math.min(99, Math.max(1, value(model.weights[m], x)));
  };
}
/** What the fuller model looks at, per 90 minutes. */
const SEEN = { GK: ["conceded", "saves"], other: ["tackles", "cbi", "recoveries", "goals", "xa", "assists"] };
const looksAt = (m: Model) => (m === "GK" ? SEEN.GK : SEEN.other);
export interface FullRecord { role: Role; team: number; share: number; per90: Record<string, number> }
/** Sources define a tackle differently, so each figure is measured against others in the same position and source before the model sees it. */
function spread(rows: number[][]): number[][] {
  const n = rows.length, mean = rows[0].map((_, i) => rows.reduce((s, r) => s + r[i], 0) / n), sd = mean.map((m, i) => Math.sqrt(rows.reduce((s, r) => s + (r[i] - m) ** 2, 0) / n) || 1);
  return rows.map((r) => r.map((v, i) => (v - mean[i]) / sd[i]));
}
const fullInputs = (l: { share: number; club: { attack: number; defence: number }; seen: number[] }[]) => { const z = spread(l.map((r) => r.seen)); return l.map((r, i) => [1, Math.min(1, r.share), r.club.attack, r.club.defence, ...z[i]]); };

/** Estimates for a league whose feed counts more. A player with a figure missing gets none. */
export function fullEstimates(people: FullRecord[]): (number | null)[] {
  const model = getSeasonModel(), date = one<{ d: string | null }>("SELECT max(date) AS d FROM club_ratings")?.d, out: (number | null)[] = people.map(() => null);
  if (!model || !date) return out;
  const s = untilNextImport("strengths now", () => strengths(date, null));
  for (const { id } of MODELS) {
    const group = people.flatMap((p, i) => { const club = s.club.get(p.team), seen = looksAt(id).map((k) => p.per90[k]); return modelOf(p.role) === id && club && seen.every(Number.isFinite) ? [{ i, share: p.share, club, seen }] : []; });
    // Too few to say what is normal for the position.
    if (group.length < 8) continue;
    fullInputs(group).forEach((x, k) => { out[group[k].i] = Math.min(99, Math.max(1, value(model.full.weights[id], x))); });
  }
  return out;
}
export const matchWord = (r: number): string => (r >= 0.7 ? "closely" : r >= 0.45 ? "fairly well" : "only loosely");
