import { cache } from "react";
import { getBootstrap, getFixtures, getElementSummary } from "@/lib/fpl/client";
import type { FplElement, FplFixture } from "@/lib/fpl/types";
import {
  buildResolvedMatches,
  buildTeamRatings,
  computeLeagueAverages,
  getHeadToHead,
  getRecentForm,
  type LeagueAverages,
  type ResolvedMatch,
  type TeamRating,
} from "./teamStrength";
import { predictMatch, type MatchPrediction } from "./poisson";
import { getFplPrediction } from "@/lib/platform/queries";
import { predictPlayerPoints, type PositionShort } from "./points";

const NEUTRAL_RATING: TeamRating = {
  attackHome: 1,
  attackAway: 1,
  defenceHome: 1,
  defenceAway: 1,
  sotConcededHome: 1,
  sotConcededAway: 1,
  sampleWeight: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Loads live FPL data, folds it together with ten seasons of match history,
 * and builds every team's attack/defence ratings — once per request (React's
 * `cache` dedupes repeat calls across server components/route handlers
 * rendering the same request).
 */
export const getEngineData = cache(async () => {
  const [bootstrap, fixtures] = await Promise.all([getBootstrap(), getFixtures()]);

  const teamById = new Map(bootstrap.teams.map((t) => [t.id, t]));
  const teamNames = bootstrap.teams.map((t) => t.name);
  const elementTypeById = new Map(bootstrap.element_types.map((t) => [t.id, t.singular_name_short as PositionShort]));

  const liveResults = fixtures
    .filter(
      (f): f is FplFixture & { team_h_score: number; team_a_score: number; kickoff_time: string } =>
        f.finished && f.team_h_score != null && f.team_a_score != null && !!f.kickoff_time
    )
    .map((f) => ({
      date: f.kickoff_time.slice(0, 10),
      home: teamById.get(f.team_h)!.name,
      away: teamById.get(f.team_a)!.name,
      hg: f.team_h_score,
      ag: f.team_a_score,
    }));

  const matches = buildResolvedMatches(teamNames, liveResults);
  const ratings = buildTeamRatings(matches, teamNames);
  const league = computeLeagueAverages(matches);

  const gamesPlayedByTeam = new Map<number, number>();
  for (const t of bootstrap.teams) {
    const played = fixtures.filter((f) => f.finished && (f.team_h === t.id || f.team_a === t.id)).length;
    gamesPlayedByTeam.set(t.id, played);
  }

  const positionAverages = new Map<PositionShort, { xg90: number; xa90: number }>();
  for (const pos of ["GKP", "DEF", "MID", "FWD"] as PositionShort[]) {
    const inPos = bootstrap.elements.filter(
      (e) => elementTypeById.get(e.element_type) === pos && e.minutes > 300
    );
    const avg = (key: "expected_goals_per_90" | "expected_assists_per_90") =>
      inPos.length ? inPos.reduce((s, e) => s + (e[key] ?? 0), 0) / inPos.length : 0;
    positionAverages.set(pos, { xg90: avg("expected_goals_per_90"), xa90: avg("expected_assists_per_90") });
  }

  return {
    bootstrap,
    fixtures,
    teamById,
    teamNames,
    matches,
    ratings,
    league,
    elementTypeById,
    gamesPlayedByTeam,
    positionAverages,
  };
});

export interface FixtureGoalExpectation {
  lambdaHome: number;
  lambdaAway: number;
  homeBaseline: number; // this home team's average lambda in a neutral home fixture
  awayBaseline: number;
}

export function ratingFor(ratings: Map<string, TeamRating>, team: string): TeamRating {
  return ratings.get(team) ?? NEUTRAL_RATING;
}

export function predictFixtureGoals(
  ratings: Map<string, TeamRating>,
  league: LeagueAverages,
  matches: ResolvedMatch[],
  homeTeam: string,
  awayTeam: string
): FixtureGoalExpectation {
  const home = ratingFor(ratings, homeTeam);
  const away = ratingFor(ratings, awayTeam);

  let lambdaHome = league.homeGoals * home.attackHome * away.defenceAway;
  let lambdaAway = league.awayGoals * away.attackAway * home.defenceHome;

  const h2h = getHeadToHead(matches, homeTeam, awayTeam);
  if (h2h.sampleSize >= 3) {
    const nudge = clamp(h2h.marginForA * 0.12, -0.6, 0.6);
    lambdaHome += nudge;
    lambdaAway -= nudge;
  }

  return {
    lambdaHome: clamp(lambdaHome, 0.15, 5),
    lambdaAway: clamp(lambdaAway, 0.15, 5),
    homeBaseline: league.homeGoals * home.attackHome,
    awayBaseline: league.awayGoals * away.attackAway,
  };
}

export function predictExpectedSotAgainst(
  ratings: Map<string, TeamRating>,
  league: LeagueAverages,
  defendingTeam: string,
  attackingTeam: string,
  venue: "home" | "away"
): number {
  const def = ratingFor(ratings, defendingTeam);
  const atk = ratingFor(ratings, attackingTeam);
  const base = venue === "home" ? league.homeSotAgainst : league.awaySotAgainst;
  const defFactor = venue === "home" ? def.sotConcededHome : def.sotConcededAway;
  const atkFactor = venue === "home" ? atk.attackAway : atk.attackHome;
  return base * defFactor * atkFactor;
}

export interface FixturePrediction {
  fixtureId: number;
  gameweek: number | null;
  kickoff: string | null;
  homeTeam: { id: number; name: string; short: string };
  awayTeam: { id: number; name: string; short: string };
  goals: FixtureGoalExpectation;
  match: MatchPrediction;
  headToHead: ReturnType<typeof getHeadToHead>;
  /** The match page for this fixture, when the prediction came from the platform's own models. */
  matchId: number | null;
}

/** Prefers the platform's stored prediction; falls back to this file's own model when there's no database. */
function fromPlatform(fixtureId: number, own: FixtureGoalExpectation): { goals: FixtureGoalExpectation; match: MatchPrediction; matchId: number } | null {
  const p = getFplPrediction(fixtureId);
  if (!p) return null;
  const mk = p.detail.markets, lines = mk.scorelines.map((x) => ({ home: x.h, away: x.a, prob: x.p }));
  return {
    matchId: p.matchId,
    // Player rates are season averages, so the fixture is compared with the team's own season average.
    goals: { lambdaHome: p.lh, lambdaAway: p.la, homeBaseline: p.usual.home ?? own.homeBaseline, awayBaseline: p.usual.away ?? own.awayBaseline },
    match: {
      lambdaHome: p.lh, lambdaAway: p.la, homeWin: p.p[0], draw: p.p[1], awayWin: p.p[2], over25: mk.over["2.5"], under25: 1 - mk.over["2.5"], btts: mk.btts,
      mostLikelyScore: lines[0], topScorelines: lines.slice(0, 3), matrix: p.detail.matrix,
    },
  };
}

export async function predictFixture(fixture: FplFixture): Promise<FixturePrediction | null> {
  const data = await getEngineData();
  const home = data.teamById.get(fixture.team_h);
  const away = data.teamById.get(fixture.team_a);
  if (!home || !away) return null;

  const own = predictFixtureGoals(data.ratings, data.league, data.matches, home.name, away.name);
  const { goals, match, matchId } = fromPlatform(fixture.id, own) ?? { goals: own, match: predictMatch(own.lambdaHome, own.lambdaAway), matchId: null };
  const headToHead = getHeadToHead(data.matches, home.name, away.name);

  return {
    fixtureId: fixture.id,
    gameweek: fixture.event,
    kickoff: fixture.kickoff_time,
    homeTeam: { id: home.id, name: home.name, short: home.short_name },
    awayTeam: { id: away.id, name: away.name, short: away.short_name },
    goals,
    match,
    headToHead,
    matchId,
  };
}

export async function getUpcomingFixturePredictions(limit = 10): Promise<FixturePrediction[]> {
  const data = await getEngineData();
  const nextEvent = data.bootstrap.events.find((e) => e.is_next) ?? data.bootstrap.events.find((e) => e.is_current);
  const upcoming = data.fixtures
    .filter((f) => !f.finished && f.kickoff_time)
    .filter((f) => (nextEvent ? f.event === nextEvent.id : true))
    .sort((a, b) => (a.kickoff_time ?? "").localeCompare(b.kickoff_time ?? ""))
    .slice(0, limit);

  const predictions = await Promise.all(upcoming.map(predictFixture));
  return predictions.filter((p): p is FixturePrediction => p !== null);
}

export interface PlayerPrediction {
  element: FplElement;
  position: PositionShort;
  team: { id: number; name: string; short: string };
  opponent: { id: number; name: string; short: string; venue: "H" | "A" } | null;
  fixturePrediction: FixturePrediction | null;
  points: ReturnType<typeof predictPlayerPoints> | null;
}

export async function predictPlayerNextFixture(elementId: number): Promise<PlayerPrediction | null> {
  const data = await getEngineData();
  const element = data.bootstrap.elements.find((e) => e.id === elementId);
  if (!element) return null;

  const team = data.teamById.get(element.team)!;
  const position = data.elementTypeById.get(element.element_type)!;

  const nextFixture = data.fixtures
    .filter((f) => !f.finished && (f.team_h === team.id || f.team_a === team.id))
    .sort((a, b) => (a.kickoff_time ?? "").localeCompare(b.kickoff_time ?? ""))[0];

  if (!nextFixture) {
    return { element, position, team: { id: team.id, name: team.name, short: team.short_name }, opponent: null, fixturePrediction: null, points: null };
  }

  const fixturePrediction = await predictFixture(nextFixture);
  if (!fixturePrediction) {
    return { element, position, team: { id: team.id, name: team.name, short: team.short_name }, opponent: null, fixturePrediction: null, points: null };
  }

  const isHome = nextFixture.team_h === team.id;
  const venue: "H" | "A" = isHome ? "H" : "A";
  const opponentTeam = isHome ? fixturePrediction.awayTeam : fixturePrediction.homeTeam;

  const lambdaFor = isHome ? fixturePrediction.goals.lambdaHome : fixturePrediction.goals.lambdaAway;
  const lambdaAgainst = isHome ? fixturePrediction.goals.lambdaAway : fixturePrediction.goals.lambdaHome;
  const baseline = isHome ? fixturePrediction.goals.homeBaseline : fixturePrediction.goals.awayBaseline;
  const attackFactor = baseline > 0 ? lambdaFor / baseline : 1;
  const cleanSheetProbability = isHome ? fixturePrediction.match.matrix.reduce((s, row) => s + row[0], 0) : fixturePrediction.match.matrix[0].reduce((s, p) => s + p, 0);

  const expectedSotAgainst = predictExpectedSotAgainst(
    data.ratings,
    data.league,
    team.name,
    opponentTeam.name,
    isHome ? "home" : "away"
  );

  const gamesPlayedByTeam = data.gamesPlayedByTeam.get(team.id) ?? 1;
  const posAvg = data.positionAverages.get(position) ?? { xg90: 0, xa90: 0 };

  const points = predictPlayerPoints(
    element,
    position,
    gamesPlayedByTeam,
    posAvg,
    { lambdaFor, lambdaAgainst, attackFactor, expectedSotAgainst },
    cleanSheetProbability
  );

  return {
    element,
    position,
    team: { id: team.id, name: team.name, short: team.short_name },
    opponent: { ...opponentTeam, venue },
    fixturePrediction,
    points,
  };
}

export async function searchPlayers(query: string, limit = 15): Promise<FplElement[]> {
  const data = await getEngineData();
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return data.bootstrap.elements
    .filter((e) => {
      const full = `${e.first_name} ${e.second_name} ${e.web_name}`.toLowerCase();
      return full.includes(q);
    })
    .sort((a, b) => b.total_points - a.total_points)
    .slice(0, limit);
}

export interface PlayerGameweekPoint {
  round: number;
  points: number;
  minutes: number;
  expectedGoals: number;
  expectedAssists: number;
}

/** Per-gameweek history for this season, for trend charts — not needed for predictions, so it's fetched lazily. */
export async function getPlayerGameweekHistory(elementId: number): Promise<PlayerGameweekPoint[]> {
  const summary = await getElementSummary(elementId);
  return summary.history.map((h) => ({
    round: h.round,
    points: h.total_points,
    minutes: h.minutes,
    expectedGoals: Number(h.expected_goals),
    expectedAssists: Number(h.expected_assists),
  }));
}

export { getRecentForm };
