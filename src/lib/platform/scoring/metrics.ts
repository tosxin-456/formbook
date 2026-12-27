// What each figure means, and how much each one counts for each position. Shared by the server and the browser.
import type { Field } from "./events.ts";
import type { Role } from "../squadRoles.ts";

/** Season totals. A field that a source doesn't record is absent, never zero. "adj" holds counts scaled to an even share of the ball. */
export interface Totals { minutes: number; counts: Partial<Record<Field | ExtraField, number>>; adj: Partial<Record<Field, number>> }
/** Recorded only by season-total providers such as the Premier League fantasy feed. */
export type ExtraField = "all_xg" | "def_actions" | "team_xg_against";
export const ADJUSTED: Field[] = ["tackles_won", "interceptions", "clearances", "blocks", "recoveries", "pressures"];

export type Family = "Scoring" | "Creating" | "Moving the ball" | "Keeping the ball" | "Defending" | "In the air" | "Mistakes" | "Goalkeeping";
export interface Stat { id: string; name: string; help: string; family: Family; low?: boolean; unit?: "%" | "goals"; digits?: number; from: (t: Totals) => number | null }

const has = (t: Totals, ...f: (Field | ExtraField)[]) => f.every((x) => t.counts[x] != null);
const n = (t: Totals, f: Field | ExtraField) => t.counts[f]!;
const per90 = (...f: (Field | ExtraField)[]) => (t: Totals) => (has(t, ...f) && t.minutes > 0 ? (f.reduce((s, x) => s + n(t, x), 0) / t.minutes) * 90 : null);
const adj90 = (f: Field) => (t: Totals) => (t.adj[f] != null && t.minutes > 0 ? (t.adj[f]! / t.minutes) * 90 : null);
/** A share needs a few attempts before it means anything. */
const share = (a: Field, of: Field[], least = 5) => (t: Totals) => { if (!has(t, a, ...of)) return null; const d = of.reduce((s, x) => s + n(t, x), 0); return d >= least ? n(t, a) / d : null; };
const s = (id: string, family: Family, name: string, help: string, from: Stat["from"], extra: Partial<Stat> = {}): Stat => ({ id, family, name, help, from, ...extra });
const EVEN = "Scaled as if his team had half the ball, because teams without it get more chances to do this.";

export const STATS: Stat[] = [
  s("npGoals", "Scoring", "Goals without penalties", "Goals from open play and set pieces, per 90 minutes.", per90("np_goals")),
  s("allGoals", "Scoring", "Goals", "All goals, penalties included, per 90 minutes.", per90("goals")),
  s("npxg", "Scoring", "Expected goals", "What his chances were worth, without penalties, per 90 minutes.", per90("np_xg")),
  s("allXg", "Scoring", "Expected goals, penalties included", "What his chances were worth, per 90 minutes.", per90("all_xg")),
  s("finishing", "Scoring", "Goals above expected", "Goals scored minus what the chances were worth, without penalties, per 90 minutes.", (t) => (has(t, "np_goals", "np_xg") ? ((n(t, "np_goals") - n(t, "np_xg")) / t.minutes) * 90 : null), { unit: "goals" }),
  s("conversion", "Scoring", "Shots that became goals", "Without penalties.", share("np_goals", ["np_shots"]), { unit: "%" }),
  s("onTarget", "Scoring", "Shots on target", "Share of shots, without penalties.", share("sot", ["np_shots"]), { unit: "%" }),
  s("shots", "Scoring", "Shots", "Per 90 minutes, without penalties.", per90("np_shots")),
  s("boxTouches", "Scoring", "Actions in the opposition box", "Passes, shots, dribbles and losses there, per 90 minutes.", per90("box_touches")),
  s("offsides", "Scoring", "Offsides", "Times flagged on his own runs, per 90 minutes.", per90("offsides"), { low: true }),
  s("xa", "Creating", "Expected assists", "What the shots he set up were worth, per 90 minutes.", per90("xa")),
  s("assists", "Creating", "Assists", "Per 90 minutes.", per90("assists")),
  s("keyPasses", "Creating", "Chances created", "Passes that led to a shot, per 90 minutes.", per90("key_passes")),
  s("sca", "Creating", "Shot-creating actions", "The last two passes, dribbles or fouls won before a shot, per 90 minutes.", per90("sca")),
  s("gca", "Creating", "Goal-creating actions", "The same, before a goal.", per90("gca")),
  s("through", "Creating", "Through balls", "Completed, per 90 minutes.", per90("through_balls")),
  s("crosses", "Creating", "Crosses completed", "Per 90 minutes.", per90("crosses_completed")),
  s("crossPct", "Creating", "Cross accuracy", "Share of crosses that found a team-mate.", share("crosses_completed", ["crosses"], 10), { unit: "%" }),
  s("progPasses", "Moving the ball", "Progressive passes", "Completed in play, ending at least a quarter closer to goal, per 90 minutes.", per90("prog_passes")),
  s("thirdPasses", "Moving the ball", "Passes into the final third", "Completed in play, per 90 minutes.", per90("third_passes")),
  s("boxPasses", "Moving the ball", "Passes into the box", "Completed in play, per 90 minutes.", per90("box_passes")),
  s("progCarries", "Moving the ball", "Progressive carries", "Runs with the ball ending at least a quarter closer to goal, per 90 minutes.", per90("prog_carries")),
  s("thirdCarries", "Moving the ball", "Carries into the final third", "Per 90 minutes.", per90("third_carries")),
  s("boxCarries", "Moving the ball", "Carries into the box", "Per 90 minutes.", per90("box_carries")),
  s("takeons", "Moving the ball", "Successful dribbles", "Opponents beaten, per 90 minutes.", per90("takeons_won")),
  s("takeonPct", "Moving the ball", "Dribble success", "Share of dribbles that worked.", share("takeons_won", ["takeons"]), { unit: "%" }),
  s("passPct", "Keeping the ball", "Pass completion", "Share of passes that found a team-mate.", share("completed", ["passes"], 50), { unit: "%" }),
  s("longPct", "Keeping the ball", "Long passes completed", "Share of passes over 35 yards.", share("long_completed", ["long_passes"], 10), { unit: "%" }),
  s("losses", "Keeping the ball", "Times he lost the ball", "Tackled or miscontrolled, for every 100 passes and dribbles.", (t) => { if (!has(t, "dispossessed", "miscontrols", "passes", "takeons")) return null; const d = n(t, "passes") + n(t, "takeons"); return d >= 50 ? (100 * (n(t, "dispossessed") + n(t, "miscontrols"))) / d : null; }, { low: true }),
  s("riskyLosses", "Mistakes", "Balls lost in his own half", "Tackled or miscontrolled there, per 90 minutes.", per90("risky_losses"), { low: true }),
  s("duelPct", "Defending", "Ground duels won", "Tackles won as a share of tackles tried plus times dribbled past.", share("tackles_won", ["tackles", "dribbled_past"]), { unit: "%" }),
  s("tacklesWon", "Defending", "Tackles won", `Per 90 minutes. ${EVEN}`, adj90("tackles_won")),
  s("tackles", "Defending", "Tackles", "Per 90 minutes, not adjusted for how much of the ball his team had.", per90("tackles")),
  s("interceptions", "Defending", "Interceptions", `Per 90 minutes. ${EVEN}`, adj90("interceptions")),
  s("clearances", "Defending", "Clearances", `Per 90 minutes. ${EVEN}`, adj90("clearances")),
  s("blocks", "Defending", "Blocks", `Passes and shots blocked, per 90 minutes. ${EVEN}`, adj90("blocks")),
  s("shotsBlocked", "Defending", "Shots blocked", "Per 90 minutes.", per90("shots_blocked")),
  s("recoveries", "Defending", "Loose balls won", `Per 90 minutes. ${EVEN}`, adj90("recoveries")),
  s("allRecoveries", "Defending", "Balls won back", "Per 90 minutes, not adjusted for how much of the ball his team had.", (t) => (t.adj.recoveries == null ? per90("recoveries")(t) : null)),
  s("defActions", "Defending", "Blocks, clearances and interceptions", "Counted together by the provider, per 90 minutes.", per90("def_actions")),
  s("dribbledPast", "Defending", "Times dribbled past", "Per 90 minutes.", per90("dribbled_past"), { low: true }),
  s("pressures", "Defending", "Pressures", `Times he closed someone down, per 90 minutes. ${EVEN}`, adj90("pressures")),
  s("pressPct", "Defending", "Pressures that worked", "His team had the ball within five seconds.", share("pressures_won", ["pressures"], 20), { unit: "%" }),
  s("aerialPct", "In the air", "Aerial duels won", "Share of the ones he contested.", share("aerial_won", ["aerial_won", "aerial_lost"]), { unit: "%" }),
  s("aerials", "In the air", "Aerial duels won per 90", "Per 90 minutes.", per90("aerial_won")),
  s("errors", "Mistakes", "Mistakes leading to a shot", "Per 90 minutes.", per90("errors"), { low: true, digits: 3 }),
  s("errorsGoal", "Mistakes", "Mistakes leading to a goal", "The opponent's next shot, within 15 seconds, went in. Per 90 minutes.", per90("errors_goal"), { low: true, digits: 3 }),
  s("fouls", "Mistakes", "Fouls", "Per 90 minutes.", per90("fouls"), { low: true }),
  s("prevented", "Goalkeeping", "Goals prevented", "Shots on target faced, weighed by how good each chance was, minus goals let in. Without penalties, per 90 minutes.", (t) => (has(t, "xg_faced", "np_conceded") ? ((n(t, "xg_faced") - n(t, "np_conceded")) / t.minutes) * 90 : null), { unit: "goals" }),
  s("teamPrevented", "Goalkeeping", "Goals conceded against expected", "Expected goals against his team while he played, minus goals let in, per 90 minutes. Shared with the defence.", (t) => (has(t, "team_xg_against", "conceded") ? ((n(t, "team_xg_against") - n(t, "conceded")) / t.minutes) * 90 : null), { unit: "goals" }),
  s("savePct", "Goalkeeping", "Save percentage", "Shots on target kept out, without penalties. Ignores how hard they were.", share("saves", ["sot_faced"], 10), { unit: "%" }),
  s("saves", "Goalkeeping", "Saves", "Per 90 minutes. Busy goalkeepers make more.", per90("saves")),
  s("conceded", "Goalkeeping", "Goals conceded", "Per 90 minutes. Shared with the defence.", per90("conceded"), { low: true }),
  s("cleanSheets", "Goalkeeping", "Clean sheets", "Per 90 minutes. Shared with the whole team.", per90("clean_sheets")),
  s("pensSaved", "Goalkeeping", "Penalties kept out", "Share of penalties on target. Shoot-outs don't count.", share("pens_saved", ["pens_faced"], 3), { unit: "%" }),
  s("claims", "Goalkeeping", "Crosses and high balls dealt with", "Caught or punched, per 90 minutes.", per90("claims")),
  s("sweeps", "Goalkeeping", "Times he came out to sweep up", "Per 90 minutes.", per90("sweeps")),
  s("sweepsOut", "Goalkeeping", "Sweeping outside his box", "Per 90 minutes.", per90("sweeps_out")),
];
export const STAT = new Map(STATS.map((x) => [x.id, x]));
export const show = (x: Stat, v: number): string => (x.unit === "%" ? `${(100 * v).toFixed(0)}%` : `${x.unit === "goals" && v > 0 ? "+" : ""}${v.toFixed(x.digits ?? 2)}`);

/** Left and right are judged alike, so they share a model and are ranked together. */
export type Model = "GK" | "CB" | "FB" | "DM" | "CM" | "AM" | "W" | "ST";
export const MODELS: { id: Model; name: string; plural: string; roles: Role[] }[] = [
  { id: "GK", name: "Goalkeeper", plural: "Goalkeepers", roles: ["GK"] }, { id: "CB", name: "Centre-back", plural: "Centre-backs", roles: ["CB"] }, { id: "FB", name: "Full-back", plural: "Full-backs", roles: ["LB", "RB"] },
  { id: "DM", name: "Defensive midfielder", plural: "Defensive midfielders", roles: ["DM"] }, { id: "CM", name: "Central midfielder", plural: "Central midfielders", roles: ["CM"] }, { id: "AM", name: "Attacking midfielder", plural: "Attacking midfielders", roles: ["AM"] },
  { id: "W", name: "Winger", plural: "Wingers", roles: ["LW", "RW"] }, { id: "ST", name: "Striker", plural: "Strikers", roles: ["ST"] },
];
export const modelOf = (r: Role): Model => MODELS.find((m) => m.roles.includes(r))!.id;

export interface Part { name: string; weight: number; stats: [string, number][] }
export type Weights = Record<Model, Part[]>;
const part = (name: string, weight: number, ...stats: [string, number][]): Part => ({ name, weight, stats });
/** A starting point, not a law of football. Editable in the app; every version is kept. */
export const DEFAULT_WEIGHTS: Weights = {
  GK: [part("Shot-stopping", 45, ["prevented", 1]), part("Mistakes", 15, ["errors", 1]), part("Crosses and high balls", 15, ["claims", 1]), part("Sweeping up", 10, ["sweepsOut", 1]), part("Passing", 15, ["passPct", 0.4], ["longPct", 0.6])],
  CB: [part("Defensive duels", 20, ["duelPct", 0.6], ["dribbledPast", 0.4]), part("Interceptions", 15, ["interceptions", 1]), part("Aerial duels", 15, ["aerialPct", 0.7], ["aerials", 0.3]), part("Mistakes and fouls", 15, ["errors", 0.7], ["fouls", 0.3]), part("Blocks and clearances", 10, ["blocks", 0.6], ["clearances", 0.4]), part("Moving the ball forward", 10, ["progPasses", 0.7], ["progCarries", 0.3]), part("Keeping the ball", 10, ["passPct", 0.6], ["losses", 0.4]), part("Loose balls", 5, ["recoveries", 1])],
  FB: [part("Defensive duels", 15, ["duelPct", 0.6], ["dribbledPast", 0.4]), part("Winning the ball", 15, ["tacklesWon", 0.5], ["interceptions", 0.5]), part("Loose balls", 5, ["recoveries", 1]), part("Aerial duels", 5, ["aerialPct", 1]), part("Mistakes and fouls", 10, ["errors", 0.7], ["fouls", 0.3]), part("Crossing", 10, ["crosses", 0.6], ["crossPct", 0.4]), part("Creating chances", 15, ["xa", 0.5], ["sca", 0.5]), part("Moving the ball forward", 15, ["progCarries", 0.4], ["progPasses", 0.3], ["takeons", 0.3]), part("Getting into the box", 5, ["boxTouches", 1]), part("Keeping the ball", 5, ["losses", 1])],
  DM: [part("Winning the ball", 25, ["tacklesWon", 0.35], ["interceptions", 0.35], ["recoveries", 0.3]), part("Defensive duels", 15, ["duelPct", 0.6], ["dribbledPast", 0.4]), part("Pressing", 10, ["pressures", 0.4], ["pressPct", 0.6]), part("Aerial duels", 5, ["aerialPct", 1]), part("Moving the ball forward", 20, ["progPasses", 0.7], ["progCarries", 0.3]), part("Keeping the ball", 15, ["passPct", 0.5], ["losses", 0.5]), part("Mistakes and fouls", 10, ["errors", 0.6], ["fouls", 0.4])],
  CM: [part("Moving the ball forward", 20, ["progPasses", 0.6], ["progCarries", 0.4]), part("Creating chances", 20, ["xa", 0.5], ["sca", 0.5]), part("Keeping the ball", 15, ["passPct", 0.5], ["losses", 0.5]), part("Winning the ball", 15, ["tacklesWon", 0.3], ["interceptions", 0.35], ["recoveries", 0.35]), part("Passes into the box", 10, ["boxPasses", 1]), part("Goals", 10, ["npGoals", 0.5], ["npxg", 0.5]), part("Pressing", 5, ["pressures", 0.4], ["pressPct", 0.6]), part("Dribbling", 5, ["takeons", 1])],
  AM: [part("Creating chances", 35, ["xa", 0.4], ["sca", 0.3], ["keyPasses", 0.3]), part("Goals", 20, ["npGoals", 0.5], ["npxg", 0.5]), part("Getting into the box", 10, ["boxTouches", 1]), part("Passes into the box", 10, ["boxPasses", 0.7], ["through", 0.3]), part("Moving the ball forward", 10, ["takeons", 0.5], ["progPasses", 0.5]), part("Shooting", 5, ["onTarget", 1]), part("Keeping the ball", 10, ["losses", 0.5], ["riskyLosses", 0.5])],
  W: [part("Goals", 20, ["npGoals", 0.5], ["npxg", 0.5]), part("Creating chances", 20, ["xa", 0.5], ["sca", 0.5]), part("Dribbling", 20, ["takeons", 0.6], ["takeonPct", 0.4]), part("Carrying the ball", 10, ["progCarries", 0.5], ["boxCarries", 0.5]), part("Getting into the box", 10, ["boxTouches", 1]), part("Crossing", 5, ["crosses", 1]), part("Shooting", 5, ["onTarget", 0.5], ["conversion", 0.5]), part("Defending", 10, ["recoveries", 0.4], ["tacklesWon", 0.3], ["pressures", 0.3])],
  ST: [part("Goals", 20, ["npGoals", 1]), part("Quality of chances", 15, ["npxg", 1]), part("Shooting", 15, ["conversion", 0.5], ["onTarget", 0.5]), part("Creating chances", 10, ["xa", 0.5], ["sca", 0.3], ["assists", 0.2]), part("Getting into the box", 10, ["boxTouches", 1]), part("Aerial duels", 10, ["aerials", 0.5], ["aerialPct", 0.5]), part("Link-up play", 10, ["passPct", 0.4], ["keyPasses", 0.3], ["losses", 0.3]), part("Pressing", 5, ["pressures", 0.5], ["pressPct", 0.5]), part("Dribbling", 5, ["takeons", 1])],
};

/**
 * How well a score from the first half of 2015-16 matched the second half for the same players, from 1 (the same order) to 0 (no link).
 * Null where too few players could be tested. Goals above expected is left out of the striker score because it is goals counted again.
 */
export const REPEATS: Record<Model, number | null> = { GK: 0.06, CB: 0.5, FB: 0.59, DM: 0.56, CM: 0.74, AM: null, W: 0.72, ST: 0.6 };

/** Everything worth knowing about each position, scored or not. */
export const PROFILE: Record<Model, string[]> = {
  GK: ["prevented", "teamPrevented", "savePct", "saves", "conceded", "cleanSheets", "pensSaved", "claims", "sweeps", "sweepsOut", "errors", "errorsGoal", "passPct", "longPct"],
  CB: ["duelPct", "tacklesWon", "tackles", "interceptions", "clearances", "defActions", "blocks", "shotsBlocked", "aerialPct", "aerials", "dribbledPast", "fouls", "errors", "errorsGoal", "losses", "recoveries", "allRecoveries", "passPct", "progPasses", "progCarries", "longPct"],
  FB: ["aerials", "npGoals", "npxg", "passPct", "longPct", "duelPct", "tacklesWon", "tackles", "interceptions", "clearances", "defActions", "dribbledPast", "aerialPct", "recoveries", "allRecoveries", "errors", "errorsGoal", "fouls", "crosses", "crossPct", "keyPasses", "xa", "assists", "sca", "progPasses", "progCarries", "thirdCarries", "takeons", "boxTouches", "losses"],
  DM: ["aerials", "sca", "keyPasses", "tacklesWon", "tackles", "interceptions", "defActions", "recoveries", "allRecoveries", "duelPct", "dribbledPast", "aerialPct", "pressures", "pressPct", "blocks", "passPct", "progPasses", "thirdPasses", "progCarries", "losses", "errors", "errorsGoal", "fouls", "xa"],
  CM: ["duelPct", "dribbledPast", "aerialPct", "aerials", "passPct", "progPasses", "progCarries", "keyPasses", "xa", "assists", "thirdPasses", "boxPasses", "sca", "gca", "takeons", "npGoals", "allGoals", "npxg", "tacklesWon", "tackles", "interceptions", "recoveries", "allRecoveries", "pressures", "pressPct", "losses"],
  AM: ["finishing", "conversion", "xa", "assists", "keyPasses", "sca", "gca", "through", "npGoals", "allGoals", "npxg", "allXg", "onTarget", "boxPasses", "boxTouches", "progPasses", "takeons", "losses", "riskyLosses"],
  W: ["finishing", "npGoals", "allGoals", "npxg", "allXg", "assists", "xa", "keyPasses", "sca", "takeons", "takeonPct", "progCarries", "boxCarries", "crosses", "crossPct", "onTarget", "conversion", "boxTouches", "tacklesWon", "tackles", "pressures", "recoveries", "allRecoveries"],
  ST: ["npGoals", "allGoals", "npxg", "allXg", "finishing", "conversion", "onTarget", "shots", "boxTouches", "aerials", "aerialPct", "takeons", "assists", "xa", "sca", "keyPasses", "passPct", "losses", "pressures", "pressPct", "offsides"],
};
/** Asked for, but no source we can use records it, whatever the competition. */
export const UNRECORDED: Record<Model, string[]> = {
  GK: ["Expected goals after the shot (PSxG)"], CB: ["Passes that break a line of opponents"], FB: ["Big chances created"], DM: ["Passes that break a line of opponents"], CM: ["Passes that break a line of opponents"], AM: ["Big chances created"], W: ["Big chances created"], ST: ["Big chances missed", "Hold-up play"],
};
export const NOT_CALCULATED = [
  ["PSxG", "StatsBomb's free data doesn't include it. Goals prevented here uses how good each chance was before the shot, so it can't tell a shot into the corner from one at the keeper."],
  ["OBV", "A StatsBomb product that isn't in the free data."], ["VAEP", "It needs a trained model of its own. Not built, so not shown."], ["Line-breaking passes", "Needs the position of every opponent, which exists for only some matches."],
  ["Big chances", "Another provider's own judgement, not published for free. Expected goals does a similar job."],
] as const;

/** Lists that cut across positions. Each is the average percentile on the figures named, against others in the same position. */
export const BOARDS: { id: string; name: string; help: string; models: Model[]; stats: string[] }[] = [
  { id: "defending", name: "Best defenders of their position", help: "Ground duels won, times dribbled past, tackles won and interceptions.", models: ["CB", "FB", "DM", "CM"], stats: ["duelPct", "dribbledPast", "tacklesWon", "interceptions"] },
  { id: "attacking", name: "Best attacking players", help: "Goals, expected goals, expected assists and shot-creating actions.", models: ["FB", "CM", "AM", "W", "ST"], stats: ["npGoals", "npxg", "xa", "sca"] },
  { id: "creating", name: "Best creators", help: "Expected assists, chances created and shot-creating actions.", models: ["FB", "DM", "CM", "AM", "W", "ST"], stats: ["xa", "keyPasses", "sca"] },
  { id: "finishing", name: "Best finishers", help: "Goals above expected, shots that became goals and shots on target.", models: ["AM", "W", "ST"], stats: ["finishing", "conversion", "onTarget"] },
  { id: "ball-playing", name: "Best ball-playing defenders", help: "Progressive passes and carries, pass completion and long passes completed.", models: ["CB", "FB"], stats: ["progPasses", "progCarries", "passPct", "longPct"] },
  { id: "aerial", name: "Best in the air", help: "Share of aerial duels won, and how many.", models: ["CB", "FB", "DM", "CM", "ST"], stats: ["aerialPct", "aerials"] },
];
