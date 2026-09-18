import { cache } from "react";
import type { FplElement } from "@/lib/fpl/types";
import { getEngineData, predictFixture, predictExpectedSotAgainst, type FixturePrediction } from "./engine";
import { predictPlayerPoints, type PositionShort, type PlayerPointsPrediction } from "./points";

export interface TotwPlayer {
  element: FplElement;
  position: PositionShort;
  team: { id: number; name: string; short: string };
  opponent: { id: number; name: string; short: string; venue: "H" | "A" };
  totalPoints: number;
  prediction: PlayerPointsPrediction;
}

function cleanSheetProbabilityFor(fixture: FixturePrediction, venue: "H" | "A"): number {
  return venue === "H"
    ? fixture.match.matrix.reduce((s, row) => s + row[0], 0)
    : fixture.match.matrix[0].reduce((s, p) => s + p, 0);
}

/** Cached per request so several charts on one page can share the same league-wide projection. */
export const getTeamOfTheWeekCandidates = cache(async (): Promise<TotwPlayer[]> => {
  const data = await getEngineData();
  const nextEvent = data.bootstrap.events.find((e) => e.is_next) ?? data.bootstrap.events.find((e) => e.is_current);
  if (!nextEvent) return [];

  const gwFixtures = data.fixtures.filter((f) => f.event === nextEvent.id && !f.finished);
  const fixtureByTeam = new Map<number, { fixture: FixturePrediction; venue: "H" | "A" }>();

  for (const f of gwFixtures) {
    const pred = await predictFixture(f);
    if (!pred) continue;
    fixtureByTeam.set(f.team_h, { fixture: pred, venue: "H" });
    fixtureByTeam.set(f.team_a, { fixture: pred, venue: "A" });
  }

  const candidates: TotwPlayer[] = [];

  for (const element of data.bootstrap.elements) {
    if (element.chance_of_playing_next_round === 0) continue;
    const entry = fixtureByTeam.get(element.team);
    if (!entry) continue;

    const team = data.teamById.get(element.team)!;
    const position = data.elementTypeById.get(element.element_type)!;
    const opponentTeam = entry.venue === "H" ? entry.fixture.awayTeam : entry.fixture.homeTeam;
    const lambdaFor = entry.venue === "H" ? entry.fixture.goals.lambdaHome : entry.fixture.goals.lambdaAway;
    const lambdaAgainst = entry.venue === "H" ? entry.fixture.goals.lambdaAway : entry.fixture.goals.lambdaHome;
    const baseline = entry.venue === "H" ? entry.fixture.goals.homeBaseline : entry.fixture.goals.awayBaseline;
    const attackFactor = baseline > 0 ? lambdaFor / baseline : 1;
    const cleanSheetProbability = cleanSheetProbabilityFor(entry.fixture, entry.venue);

    const expectedSotAgainst = predictExpectedSotAgainst(
      data.ratings,
      data.league,
      team.name,
      opponentTeam.name,
      entry.venue === "H" ? "home" : "away"
    );

    const gamesPlayedByTeam = data.gamesPlayedByTeam.get(team.id) ?? 1;
    const posAvg = data.positionAverages.get(position) ?? { xg90: 0, xa90: 0 };

    const prediction = predictPlayerPoints(
      element,
      position,
      gamesPlayedByTeam,
      posAvg,
      { lambdaFor, lambdaAgainst, attackFactor, expectedSotAgainst },
      cleanSheetProbability
    );

    candidates.push({
      element,
      position,
      team: { id: team.id, name: team.name, short: team.short_name },
      opponent: { ...opponentTeam, venue: entry.venue },
      totalPoints: prediction.totalPoints,
      prediction,
    });
  }

  return candidates.sort((a, b) => b.totalPoints - a.totalPoints);
});

export interface TeamOfTheWeek {
  gameweek: { id: number; name: string; deadline: string };
  formation: string;
  goalkeeper: TotwPlayer;
  defenders: TotwPlayer[];
  midfielders: TotwPlayer[];
  forwards: TotwPlayer[];
  captain: TotwPlayer;
  viceCaptain: TotwPlayer;
  totalPredictedPoints: number;
  /** Best achievable total for every valid formation, so the pick can be shown against its alternatives. */
  formations: { formation: string; total: number }[];
}

function sumTop(arr: TotwPlayer[], n: number): number {
  return arr.slice(0, n).reduce((s, p) => s + p.totalPoints, 0);
}

export async function getTeamOfTheWeek(): Promise<TeamOfTheWeek | null> {
  const data = await getEngineData();
  const nextEvent = data.bootstrap.events.find((e) => e.is_next) ?? data.bootstrap.events.find((e) => e.is_current);
  if (!nextEvent) return null;

  const candidates = await getTeamOfTheWeekCandidates();
  const byPos: Record<PositionShort, TotwPlayer[]> = {
    GKP: candidates.filter((c) => c.position === "GKP"),
    DEF: candidates.filter((c) => c.position === "DEF"),
    MID: candidates.filter((c) => c.position === "MID"),
    FWD: candidates.filter((c) => c.position === "FWD"),
  };
  if (!byPos.GKP.length) return null;

  let best: { def: number; mid: number; fwd: number; total: number } | null = null;
  const formations: { formation: string; total: number }[] = [];
  for (const def of [3, 4, 5]) {
    for (const mid of [2, 3, 4, 5]) {
      const fwd = 10 - def - mid;
      if (fwd < 1 || fwd > 3) continue;
      if (byPos.DEF.length < def || byPos.MID.length < mid || byPos.FWD.length < fwd) continue;

      const total = byPos.GKP[0].totalPoints + sumTop(byPos.DEF, def) + sumTop(byPos.MID, mid) + sumTop(byPos.FWD, fwd);
      formations.push({ formation: `${def}-${mid}-${fwd}`, total: Math.round(total * 10) / 10 });
      if (!best || total > best.total) best = { def, mid, fwd, total };
    }
  }
  if (!best) return null;

  const goalkeeper = byPos.GKP[0];
  const defenders = byPos.DEF.slice(0, best.def);
  const midfielders = byPos.MID.slice(0, best.mid);
  const forwards = byPos.FWD.slice(0, best.fwd);
  const ranked = [goalkeeper, ...defenders, ...midfielders, ...forwards].sort((a, b) => b.totalPoints - a.totalPoints);

  return {
    gameweek: { id: nextEvent.id, name: nextEvent.name, deadline: nextEvent.deadline_time },
    formation: `${best.def}-${best.mid}-${best.fwd}`,
    goalkeeper,
    defenders,
    midfielders,
    forwards,
    captain: ranked[0],
    viceCaptain: ranked[1],
    totalPredictedPoints: Math.round(best.total * 10) / 10,
    formations,
  };
}
