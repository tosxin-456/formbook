import type { FplElement } from "@/lib/fpl/types";

export type PositionShort = "GKP" | "DEF" | "MID" | "FWD";

const GOAL_POINTS: Record<PositionShort, number> = { GKP: 6, DEF: 6, MID: 5, FWD: 4 };
const CS_POINTS: Record<PositionShort, number> = { GKP: 4, DEF: 4, MID: 1, FWD: 0 };
const DC_THRESHOLD: Partial<Record<PositionShort, number>> = { DEF: 10, MID: 12 };
const ASSIST_POINTS = 3;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Falls back to a position-average per-90 rate when a player's own sample is tiny. */
function shrinkToPositionAverage(
  playerRate: number,
  minutes: number,
  positionAverageRate: number,
  fullSampleMinutes = 900
): number {
  const weight = clamp(minutes / fullSampleMinutes, 0, 1);
  return playerRate * weight + positionAverageRate * (1 - weight);
}

export interface FixtureContext {
  lambdaFor: number; // this player's team expected goals in the fixture
  lambdaAgainst: number; // opponent's expected goals
  attackFactor: number; // fixtureLambdaFor / team's average lambda in a neutral fixture at this venue
  expectedSotAgainst: number; // shots on target this player's team is expected to face
}

export interface PlayerPointsPrediction {
  expectedMinutes: number;
  expectedGoals: number;
  expectedAssists: number;
  cleanSheetProbability: number;
  breakdown: {
    appearance: number;
    goals: number;
    assists: number;
    cleanSheet: number;
    goalsConceded: number;
    saves: number;
    defensiveContribution: number;
    bonus: number;
    cards: number;
  };
  totalPoints: number;
}

export function predictPlayerPoints(
  element: FplElement,
  position: PositionShort,
  gamesPlayedByTeam: number,
  positionAverages: { xg90: number; xa90: number },
  fixture: FixtureContext,
  cleanSheetProbability: number
): PlayerPointsPrediction {
  const played = Math.max(gamesPlayedByTeam, 1);
  const availability =
    element.status === "a"
      ? 1
      : element.chance_of_playing_next_round != null
      ? element.chance_of_playing_next_round / 100
      : element.status === "d"
      ? 0.5
      : 0.05;

  const avgMinutesPerTeamGame = element.minutes / played;
  const expectedMinutes = clamp(avgMinutesPerTeamGame, 0, 90) * availability;

  const xg90 = shrinkToPositionAverage(element.expected_goals_per_90, element.minutes, positionAverages.xg90);
  const xa90 = shrinkToPositionAverage(element.expected_assists_per_90, element.minutes, positionAverages.xa90);

  const expectedGoals = (xg90 / 90) * expectedMinutes * fixture.attackFactor;
  const expectedAssists = (xa90 / 90) * expectedMinutes * fixture.attackFactor;

  const appearances = Math.max(1, Math.round(element.minutes / 70));
  const appearance = 2 * clamp(expectedMinutes / 60, 0, 1);
  const goals = expectedGoals * GOAL_POINTS[position];
  const assists = expectedAssists * ASSIST_POINTS;

  const minutesShare = clamp(expectedMinutes / 90, 0, 1);
  const cleanSheet = cleanSheetProbability * CS_POINTS[position] * minutesShare;

  const goalsConceded =
    position === "GKP" || position === "DEF" ? -(fixture.lambdaAgainst / 2) * minutesShare : 0;

  const expectedSaves = position === "GKP" ? Math.max(0, fixture.expectedSotAgainst - fixture.lambdaAgainst) : 0;
  const saves = expectedSaves / 3;

  const threshold = DC_THRESHOLD[position];
  const defensiveContribution = threshold
    ? 2 * clamp(((element.defensive_contribution_per_90 ?? 0) * minutesShare) / threshold, 0, 1) * 0.6
    : 0;

  const bonusPerGame = element.bonus / appearances;
  const bonus = bonusPerGame * minutesShare;

  const cardRatePerGame = (element.yellow_cards + element.red_cards * 2.5) / appearances;
  const cards = -cardRatePerGame * 0.5 * minutesShare;

  const totalPoints =
    appearance + goals + assists + cleanSheet + goalsConceded + saves + defensiveContribution + bonus + cards;

  return {
    expectedMinutes,
    expectedGoals,
    expectedAssists,
    cleanSheetProbability,
    breakdown: {
      appearance,
      goals,
      assists,
      cleanSheet,
      goalsConceded,
      saves,
      defensiveContribution,
      bonus,
      cards,
    },
    totalPoints: Math.round(totalPoints * 10) / 10,
  };
}
