import history from "@/data/history.json";
import { matchTeamName } from "./teamNames";

// How fast old matches stop mattering. A half-life of ~2.5 years means a
// match from a decade ago still nudges the model (as requested — "years of
// form"), but the last couple of seasons dominate, and this season's results
// (folded in separately, see buildResolvedMatches) dominate hardest.
const HALF_LIFE_DAYS = 912;

export interface ResolvedMatch {
  date: string;
  home: string;
  away: string;
  hg: number;
  ag: number;
  hst: number | null;
  ast: number | null;
  weight: number;
}

interface RawHistoryMatch {
  date: string | null;
  home: string;
  away: string;
  hg: number;
  ag: number;
  hst: number | null;
  ast: number | null;
}

export interface LiveResult {
  date: string;
  home: string; // FPL team name
  away: string;
  hg: number;
  ag: number;
}

function decayWeight(dateStr: string, now: number): number {
  const days = (now - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24);
  return Math.pow(0.5, Math.max(days, 0) / HALF_LIFE_DAYS);
}

/**
 * Resolves every historical match's team names onto the current FPL team
 * names where a confident match exists (so "Man United" and "Man Utd" become
 * the same key), folds in this season's already-played results, and attaches
 * a recency weight to every match.
 *
 * `asOfMs` is the point in time the model should behave as if it were —
 * matches on or after it are dropped entirely (not just down-weighted), so a
 * backtest for gameweek 10 of some past season can never see gameweek 11's
 * result. It defaults to now, which is what live predictions use.
 */
export function buildResolvedMatches(
  fplTeamNames: string[],
  liveResults: LiveResult[],
  asOfMs: number = Date.now()
): ResolvedMatch[] {
  const nameCache = new Map<string, string>();

  const resolve = (raw: string): string => {
    const cached = nameCache.get(raw);
    if (cached) return cached;
    const matched = matchTeamName(raw, fplTeamNames) ?? raw;
    nameCache.set(raw, matched);
    return matched;
  };

  const resolved: ResolvedMatch[] = [];

  for (const season of (history as { seasons: { matches: RawHistoryMatch[] }[] }).seasons) {
    for (const m of season.matches) {
      if (!m.date || new Date(m.date).getTime() >= asOfMs) continue;
      resolved.push({
        date: m.date,
        home: resolve(m.home),
        away: resolve(m.away),
        hg: m.hg,
        ag: m.ag,
        hst: m.hst,
        ast: m.ast,
        weight: decayWeight(m.date, asOfMs),
      });
    }
  }

  for (const m of liveResults) {
    if (new Date(m.date).getTime() >= asOfMs) continue;
    resolved.push({
      date: m.date,
      home: m.home,
      away: m.away,
      hg: m.hg,
      ag: m.ag,
      hst: null,
      ast: null,
      weight: decayWeight(m.date, asOfMs),
    });
  }

  return resolved;
}

interface Accumulator {
  homeGoalsFor: number;
  homeGoalsAgainst: number;
  homeWeight: number;
  awayGoalsFor: number;
  awayGoalsAgainst: number;
  awayWeight: number;
  homeSotAgainst: number;
  homeSotWeight: number;
  awaySotAgainst: number;
  awaySotWeight: number;
}

function emptyAcc(): Accumulator {
  return {
    homeGoalsFor: 0,
    homeGoalsAgainst: 0,
    homeWeight: 0,
    awayGoalsFor: 0,
    awayGoalsAgainst: 0,
    awayWeight: 0,
    homeSotAgainst: 0,
    homeSotWeight: 0,
    awaySotAgainst: 0,
    awaySotWeight: 0,
  };
}

export interface LeagueAverages {
  homeGoals: number;
  awayGoals: number;
  homeSotAgainst: number; // shots on target the home side faces, on average
  awaySotAgainst: number;
}

export function computeLeagueAverages(matches: ResolvedMatch[]): LeagueAverages {
  let hg = 0;
  let ag = 0;
  let w = 0;
  let hst = 0;
  let ast = 0;
  let sotW = 0;

  for (const m of matches) {
    hg += m.hg * m.weight;
    ag += m.ag * m.weight;
    w += m.weight;
    if (m.hst != null && m.ast != null) {
      hst += m.hst * m.weight;
      ast += m.ast * m.weight;
      sotW += m.weight;
    }
  }

  return {
    homeGoals: w > 0 ? hg / w : 1.5,
    awayGoals: w > 0 ? ag / w : 1.2,
    homeSotAgainst: sotW > 0 ? ast / sotW : 4.5, // home side faces the away team's SoT
    awaySotAgainst: sotW > 0 ? hst / sotW : 5.2,
  };
}

export interface TeamRating {
  attackHome: number;
  attackAway: number;
  defenceHome: number;
  defenceAway: number;
  sotConcededHome: number; // relative to league average
  sotConcededAway: number;
  sampleWeight: number;
}

export function buildTeamRatings(
  matches: ResolvedMatch[],
  teamNames: string[]
): Map<string, TeamRating> {
  const league = computeLeagueAverages(matches);
  const acc = new Map<string, Accumulator>();
  for (const t of teamNames) acc.set(t, emptyAcc());

  for (const m of matches) {
    const home = acc.get(m.home);
    if (home) {
      home.homeGoalsFor += m.hg * m.weight;
      home.homeGoalsAgainst += m.ag * m.weight;
      home.homeWeight += m.weight;
      if (m.ast != null) {
        home.homeSotAgainst += m.ast * m.weight;
        home.homeSotWeight += m.weight;
      }
    }
    const away = acc.get(m.away);
    if (away) {
      away.awayGoalsFor += m.ag * m.weight;
      away.awayGoalsAgainst += m.hg * m.weight;
      away.awayWeight += m.weight;
      if (m.hst != null) {
        away.awaySotAgainst += m.hst * m.weight;
        away.awaySotWeight += m.weight;
      }
    }
  }

  const ratings = new Map<string, TeamRating>();
  for (const [team, a] of acc) {
    ratings.set(team, {
      attackHome: a.homeWeight > 0 ? a.homeGoalsFor / a.homeWeight / league.homeGoals : 1,
      attackAway: a.awayWeight > 0 ? a.awayGoalsFor / a.awayWeight / league.awayGoals : 1,
      defenceHome: a.homeWeight > 0 ? a.homeGoalsAgainst / a.homeWeight / league.awayGoals : 1,
      defenceAway: a.awayWeight > 0 ? a.awayGoalsAgainst / a.awayWeight / league.homeGoals : 1,
      sotConcededHome:
        a.homeSotWeight > 0 ? a.homeSotAgainst / a.homeSotWeight / league.homeSotAgainst : 1,
      sotConcededAway:
        a.awaySotWeight > 0 ? a.awaySotAgainst / a.awaySotWeight / league.awaySotAgainst : 1,
      sampleWeight: a.homeWeight + a.awayWeight,
    });
  }
  return ratings;
}

export interface HeadToHeadEntry {
  date: string;
  home: string;
  away: string;
  hg: number;
  ag: number;
}

export interface HeadToHead {
  matches: HeadToHeadEntry[];
  marginForA: number; // weighted average goal margin in favour of team A, across all meetings
  sampleSize: number;
}

/** Every meeting between two teams (either venue) over the loaded window, most recent first. */
export function getHeadToHead(matches: ResolvedMatch[], teamA: string, teamB: string): HeadToHead {
  const meetings = matches
    .filter(
      (m) =>
        (m.home === teamA && m.away === teamB) || (m.home === teamB && m.away === teamA)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  let marginSum = 0;
  let weightSum = 0;
  for (const m of meetings) {
    const margin = m.home === teamA ? m.hg - m.ag : m.ag - m.hg;
    marginSum += margin * m.weight;
    weightSum += m.weight;
  }

  return {
    matches: meetings.slice(0, 10).map((m) => ({
      date: m.date,
      home: m.home,
      away: m.away,
      hg: m.hg,
      ag: m.ag,
    })),
    marginForA: weightSum > 0 ? marginSum / weightSum : 0,
    sampleSize: meetings.length,
  };
}

export interface RecentFormEntry {
  date: string;
  opponent: string;
  venue: "H" | "A";
  goalsFor: number;
  goalsAgainst: number;
  result: "W" | "D" | "L";
}

export function getRecentForm(matches: ResolvedMatch[], team: string, count = 6): RecentFormEntry[] {
  return matches
    .filter((m) => m.home === team || m.away === team)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, count)
    .map((m) => {
      const venue: "H" | "A" = m.home === team ? "H" : "A";
      const goalsFor = venue === "H" ? m.hg : m.ag;
      const goalsAgainst = venue === "H" ? m.ag : m.hg;
      const result: "W" | "D" | "L" =
        goalsFor > goalsAgainst ? "W" : goalsFor === goalsAgainst ? "D" : "L";
      return {
        date: m.date,
        opponent: venue === "H" ? m.away : m.home,
        venue,
        goalsFor,
        goalsAgainst,
        result,
      };
    });
}
