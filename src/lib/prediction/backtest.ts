import fixturesHistory from "@/data/fixtures-history.json";
import { buildResolvedMatches, buildTeamRatings, computeLeagueAverages } from "./teamStrength";
import { predictMatch, type ScorelineProb } from "./poisson";
import { predictFixtureGoals } from "./engine";

interface RawFixture {
  id: number;
  gw: number;
  kickoff: string;
  home: string;
  away: string;
  hg: number;
  ag: number;
}

interface SeasonRaw {
  season: string;
  fixtures: RawFixture[];
}

const SEASONS = (fixturesHistory as { seasons: SeasonRaw[] }).seasons;

/** Most recent season first — that's the one worth checking first. */
export function getBacktestSeasons(): string[] {
  return [...SEASONS].map((s) => s.season).reverse();
}

export function getGameweeksForSeason(season: string): number[] {
  const s = SEASONS.find((s) => s.season === season);
  if (!s) return [];
  return [...new Set(s.fixtures.map((f) => f.gw))].sort((a, b) => a - b);
}

export interface BacktestFixture {
  fixtureId: number;
  gw: number;
  kickoff: string;
  home: string;
  away: string;
  actual: { hg: number; ag: number };
  predicted: {
    lambdaHome: number;
    lambdaAway: number;
    mostLikelyScore: ScorelineProb;
    homeWin: number;
    draw: number;
    awayWin: number;
  };
  result: "H" | "D" | "A";
  predictedResult: "H" | "D" | "A";
  correctResult: boolean;
  exactScore: boolean;
  probAssignedToActual: number;
}

export interface SeasonBacktest {
  season: string;
  gameweeks: Record<number, BacktestFixture[]>;
  accuracy: {
    resultAccuracy: number;
    exactScoreAccuracy: number;
    avgProbOfActualResult: number;
    fixturesCount: number;
  };
}

const seasonCache = new Map<string, SeasonBacktest>();

function outcomeOf(hg: number, ag: number): "H" | "D" | "A" {
  return hg > ag ? "H" : hg === ag ? "D" : "A";
}

/**
 * Predicts every gameweek of a past, already-finished season — each
 * gameweek's ratings are rebuilt using only matches that had actually been
 * played before that gameweek kicked off, so nothing here has seen the
 * result it's predicting. Ground truth (the actual scorelines) comes from
 * the vaastav/Fantasy-Premier-League archive, which carries real gameweek
 * numbers; team strength still comes from the same ten-season Dixon-Coles
 * model used for live predictions.
 */
export function backtestSeason(season: string): SeasonBacktest | null {
  const cached = seasonCache.get(season);
  if (cached) return cached;

  const s = SEASONS.find((s) => s.season === season);
  if (!s) return null;

  const teamNames = [...new Set(s.fixtures.flatMap((f) => [f.home, f.away]))];

  const byGw = new Map<number, RawFixture[]>();
  for (const f of s.fixtures) {
    if (!byGw.has(f.gw)) byGw.set(f.gw, []);
    byGw.get(f.gw)!.push(f);
  }

  const gameweeks: Record<number, BacktestFixture[]> = {};
  let correctResult = 0;
  let exactScore = 0;
  let probSum = 0;
  let count = 0;

  for (const [gw, fixtures] of [...byGw.entries()].sort((a, b) => a[0] - b[0])) {
    const asOfMs = Math.min(...fixtures.map((f) => new Date(f.kickoff).getTime()));
    const matches = buildResolvedMatches(teamNames, [], asOfMs);
    const ratings = buildTeamRatings(matches, teamNames);
    const league = computeLeagueAverages(matches);

    const list: BacktestFixture[] = fixtures
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
      .map((f) => {
        const goals = predictFixtureGoals(ratings, league, matches, f.home, f.away);
        const match = predictMatch(goals.lambdaHome, goals.lambdaAway);

        const result = outcomeOf(f.hg, f.ag);
        const predictedResult =
          match.homeWin >= match.draw && match.homeWin >= match.awayWin
            ? "H"
            : match.draw >= match.awayWin
            ? "D"
            : "A";
        const correct = result === predictedResult;
        const exact = match.mostLikelyScore.home === f.hg && match.mostLikelyScore.away === f.ag;
        const probOfActual = result === "H" ? match.homeWin : result === "D" ? match.draw : match.awayWin;

        correctResult += correct ? 1 : 0;
        exactScore += exact ? 1 : 0;
        probSum += probOfActual;
        count++;

        return {
          fixtureId: f.id,
          gw,
          kickoff: f.kickoff,
          home: f.home,
          away: f.away,
          actual: { hg: f.hg, ag: f.ag },
          predicted: {
            lambdaHome: goals.lambdaHome,
            lambdaAway: goals.lambdaAway,
            mostLikelyScore: match.mostLikelyScore,
            homeWin: match.homeWin,
            draw: match.draw,
            awayWin: match.awayWin,
          },
          result,
          predictedResult,
          correctResult: correct,
          exactScore: exact,
          probAssignedToActual: probOfActual,
        };
      });

    gameweeks[gw] = list;
  }

  const result: SeasonBacktest = {
    season,
    gameweeks,
    accuracy: {
      resultAccuracy: count ? correctResult / count : 0,
      exactScoreAccuracy: count ? exactScore / count : 0,
      avgProbOfActualResult: count ? probSum / count : 0,
      fixturesCount: count,
    },
  };

  seasonCache.set(season, result);
  return result;
}
