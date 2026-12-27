// Shared by the server and the browser, so both always calculate a rate the same way.
export type Position = "GKP" | "DEF" | "MID" | "FWD";
export const POSITION_NAMES: Record<Position, string> = { GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };

export interface PlayerRow {
  key: string; name: string; team: string; crest: string | null; photo: string | null; comp: string; league: string; country: string; season: string;
  provider: string; providerName: string; position: Position | null; href: string | null;
  appearances: number | null; minutes: number | null;
  /** Season totals. null means the provider doesn't record it, never zero. */
  stats: Partial<Record<StatKey, number | null>>;
}
export type StatKey = "goals" | "npGoals" | "npXg" | "xg" | "assists" | "xa" | "shots" | "keyPasses" | "boxEntries" | "dribbles" | "passes" | "passesCompleted" | "tackles" | "interceptions" | "pressures" | "saves";

export interface Metric { id: string; label: string; help: string; stat: StatKey; per: "90" | "passes"; digits: number; group: MetricGroup; short: string }
export type MetricGroup = "Scoring" | "Creating" | "On the ball" | "Winning it back" | "Goalkeeping";
export const GROUPS: MetricGroup[] = ["Scoring", "Creating", "On the ball", "Winning it back", "Goalkeeping"];
export const METRICS: Metric[] = [
  { id: "goals", label: "Goals", help: "All goals, penalties included", stat: "goals", per: "90", digits: 2, group: "Scoring", short: "Goals" },
  { id: "npGoals", label: "Goals without penalties", help: "A fairer look at finishing chances from play", stat: "npGoals", per: "90", digits: 2, group: "Scoring", short: "No-pen goals" },
  { id: "xg", label: "Expected goals (xG)", help: "How many goals the chances were worth", stat: "xg", per: "90", digits: 2, group: "Scoring", short: "xG" },
  { id: "assists", label: "Assists", help: "Passes that led straight to a goal", stat: "assists", per: "90", digits: 2, group: "Creating", short: "Assists" },
  { id: "xa", label: "Expected assists (xA)", help: "What the chances they set up were worth", stat: "xa", per: "90", digits: 2, group: "Creating", short: "xA" },
  { id: "shots", label: "Shots", help: "Attempts at goal", stat: "shots", per: "90", digits: 1, group: "Scoring", short: "Shots" },
  { id: "keyPasses", label: "Chances created", help: "Passes that led to a shot", stat: "keyPasses", per: "90", digits: 1, group: "Creating", short: "Chances" },
  { id: "boxEntries", label: "Balls into the box", help: "Completed passes and carries into the penalty area", stat: "boxEntries", per: "90", digits: 1, group: "Creating", short: "Into box" },
  { id: "dribbles", label: "Dribbles completed", help: "Opponents beaten with the ball", stat: "dribbles", per: "90", digits: 1, group: "On the ball", short: "Dribbles" },
  { id: "passing", label: "Pass completion", help: "Share of passes that found a team-mate", stat: "passesCompleted", per: "passes", digits: 0, group: "On the ball", short: "Passing" },
  { id: "tackles", label: "Tackles", help: "Tackles attempted", stat: "tackles", per: "90", digits: 1, group: "Winning it back", short: "Tackles" },
  { id: "interceptions", label: "Interceptions", help: "Opposition passes cut out", stat: "interceptions", per: "90", digits: 1, group: "Winning it back", short: "Intercepts" },
  { id: "pressures", label: "Pressures", help: "Times they closed down an opponent", stat: "pressures", per: "90", digits: 1, group: "Winning it back", short: "Pressures" },
  { id: "saves", label: "Saves", help: "Shots stopped, goalkeepers only", stat: "saves", per: "90", digits: 1, group: "Goalkeeping", short: "Saves" },
];
export const METRIC_BY_ID = new Map(METRICS.map((m) => [m.id, m]));

/** Per 90 minutes (pass completion is a share). null when either half of the sum is missing or nobody could judge from it. */
export function rate(p: PlayerRow, m: Metric): number | null {
  const v = p.stats[m.stat];
  if (v == null) return null;
  if (m.per === "passes") return p.stats.passes ? v / p.stats.passes : null;
  return p.minutes && p.minutes >= 1 ? (v / p.minutes) * 90 : null;
}
export const showRate = (v: number, m: Metric) => (m.per === "passes" ? `${Math.round(v * 100)}%` : v.toFixed(m.digits));

export interface Period { id: string; label: string; note: string; minMinutes: number; leagues: { id: string; name: string; country: string; players: number }[] }
export interface Compared { row: PlayerRow; period: string; percentiles: Record<string, number>; basis: string | null }
export interface MapPoint { key: string; name: string; team: string; league: string; position: Position | null; x: number; y: number }
export interface PlayerMap { period: string; points: MapPoint[]; leftOut: number; minMinutes: number }
export interface MatchUp { label: string; players: { key: string; name: string; photo: string | null; crest: string | null; team: string; league: string }[] }
