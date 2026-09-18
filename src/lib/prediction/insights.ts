import history from "@/data/history.json";
import { getEngineData, ratingFor } from "./engine";
import { getTeamOfTheWeekCandidates, type TotwPlayer } from "./totw";
import type { PositionShort } from "./points";

export interface TeamStrengthPoint {
  id: number;
  name: string;
  short: string;
  /** Expected goals scored per game relative to a league-average side (1.00 = average). */
  attack: number;
  /** Expected goals conceded per game relative to a league-average side (lower is better). */
  defence: number;
}

// Below this much decayed match weight (roughly a handful of games) a rating is noise, not a strength.
const MIN_RATING_SAMPLE = 8;

/**
 * Every current team's blended home/away attack and defence rating from the Dixon-Coles fit.
 * Teams with almost no history (e.g. just promoted) come back in `unrated` instead, because a
 * rating built from two games is an artefact, not a measurement.
 */
export async function getTeamStrengthPoints(): Promise<{ rated: TeamStrengthPoint[]; unrated: string[] }> {
  const data = await getEngineData();
  const rated: TeamStrengthPoint[] = [];
  const unrated: string[] = [];
  for (const t of data.bootstrap.teams) {
    const r = ratingFor(data.ratings, t.name);
    if (r.sampleWeight < MIN_RATING_SAMPLE) {
      unrated.push(t.name);
      continue;
    }
    rated.push({
      id: t.id,
      name: t.name,
      short: t.short_name,
      attack: (r.attackHome + r.attackAway) / 2,
      defence: (r.defenceHome + r.defenceAway) / 2,
    });
  }
  return { rated, unrated };
}

export type PredictedPlayerSort = "points" | "value";

/** League-wide leaderboard for the next gameweek, either by raw predicted points or points per £m. */
export async function getTopPredictedPlayers(limit: number, sort: PredictedPlayerSort = "points"): Promise<TotwPlayer[]> {
  const candidates = await getTeamOfTheWeekCandidates();
  const value = (p: TotwPlayer) => p.totalPoints / (p.element.now_cost / 10);
  // Value rankings ignore fringe players whose small minutes make the ratio noisy.
  const pool = sort === "value" ? candidates.filter((c) => c.prediction.expectedMinutes >= 45) : candidates;
  return [...pool].sort((a, b) => (sort === "value" ? value(b) - value(a) : b.totalPoints - a.totalPoints)).slice(0, limit);
}

export interface PositionRanking {
  position: PositionShort;
  rank: number;
  outOf: number;
  rows: TotwPlayer[];
}

/** The top of this player's position for the next gameweek, plus the player themselves if they sit outside it. */
export async function getPositionRanking(elementId: number, top = 6): Promise<PositionRanking | null> {
  const candidates = await getTeamOfTheWeekCandidates();
  const me = candidates.find((c) => c.element.id === elementId);
  if (!me) return null;
  const inPosition = candidates.filter((c) => c.position === me.position);
  const rank = inPosition.findIndex((c) => c.element.id === elementId) + 1;
  const rows = inPosition.slice(0, top);
  if (rank > top) rows.push(me);
  return { position: me.position, rank, outOf: inPosition.length, rows };
}

export interface SeasonSummary {
  season: string;
  matches: number;
  homeGoals: number;
  awayGoals: number;
  /** Share of a match's weight in the model today, averaged across the season (1 = as if played today). */
  weight: number;
}

const HALF_LIFE_DAYS = 912; // mirrors the decay used by teamStrength.ts

/** Per-season shape of the training data: how much of it there is, how the goals split, and how much the model still trusts it. */
export function getSeasonSummaries(): SeasonSummary[] {
  const now = Date.now();
  return (history as { seasons: { season: string; matches: { date: string | null; hg: number; ag: number }[] }[] }).seasons.map((s) => {
    let hg = 0;
    let ag = 0;
    let w = 0;
    for (const m of s.matches) {
      hg += m.hg;
      ag += m.ag;
      if (m.date) w += Math.pow(0.5, Math.max((now - new Date(m.date).getTime()) / 86_400_000, 0) / HALF_LIFE_DAYS);
    }
    const count = s.matches.length || 1;
    return { season: s.season, matches: s.matches.length, homeGoals: hg / count, awayGoals: ag / count, weight: w / count };
  });
}
