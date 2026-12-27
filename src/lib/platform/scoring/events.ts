// Counts what each player did in one match from StatsBomb's event list. Pure, so every definition here can be tested.
import type { Role } from "../squadRoles.ts";

/** One column each in player_event. Order matters: rows are written in this order. */
export const FIELDS = [
  "goals", "np_goals", "shots", "np_shots", "sot", "np_xg", "box_touches", "aerial_won", "aerial_lost", "offsides",
  "passes", "completed", "long_passes", "long_completed", "prog_passes", "third_passes", "box_passes", "through_balls", "crosses", "crosses_completed", "key_passes", "xa", "assists", "sca", "gca",
  "prog_carries", "third_carries", "box_carries", "takeons", "takeons_won", "dispossessed", "miscontrols", "risky_losses",
  "tackles", "tackles_won", "interceptions", "clearances", "blocks", "shots_blocked", "recoveries", "dribbled_past", "fouls", "errors", "errors_goal", "pressures", "pressures_won",
  "sot_faced", "saves", "conceded", "xg_faced", "np_conceded", "pens_faced", "pens_saved", "claims", "sweeps", "sweeps_out", "clean_sheets",
] as const;
export type Field = (typeof FIELDS)[number];
export type Counts = Record<Field, number>;

interface Named { name: string }
export interface DetailEvent {
  id?: string; period: number; timestamp?: string; type: Named; team: Named; possession: number; possession_team: Named; location?: [number, number]; player?: { id: number; name: string }; related_events?: string[];
  shot?: { statsbomb_xg: number; outcome: Named; type: Named; key_pass_id?: string; aerial_won?: boolean };
  pass?: { outcome?: Named; type?: Named; end_location: [number, number]; length?: number; cross?: boolean; technique?: Named; goal_assist?: boolean; shot_assist?: boolean; aerial_won?: boolean };
  carry?: { end_location: [number, number] }; dribble?: { outcome?: Named }; duel?: { type?: Named; outcome?: Named }; interception?: { outcome?: Named };
  clearance?: { aerial_won?: boolean }; miscontrol?: { aerial_won?: boolean }; block?: { offensive?: boolean }; ball_recovery?: { recovery_failure?: boolean; offensive?: boolean };
  goalkeeper?: { type?: Named; outcome?: Named };
}

const blank = (): Counts => Object.fromEntries(FIELDS.map((f) => [f, 0])) as Counts;
const inBox = (p: [number, number]) => p[0] >= 102 && p[1] >= 18 && p[1] <= 62;
const toGoal = (p: [number, number]) => Math.hypot(120 - p[0], 40 - p[1]);
/** Forward progress: the ball ends at least a quarter closer to the middle of the goal, and at least five yards closer. */
export const progresses = (a: [number, number], b: [number, number]) => toGoal(b) <= 0.75 * toGoal(a) && toGoal(a) - toGoal(b) >= 5;
const seconds = (t: string | undefined) => { const [h, m, s] = (t ?? "0:0:0").split(":").map(Number); return h * 3600 + m * 60 + s; };
const WON = /^(Won|Success)/;
const ON_TARGET = /^(Goal|Saved|Saved to Post)$/i;
/** Set pieces and restarts don't say how well someone moves the ball in play. */
const RESTART = /^(Corner|Free Kick|Throw-in|Goal Kick|Kick Off)$/;

export function countDetail(events: DetailEvent[]): Map<number, Counts> {
  const out = new Map<number, Counts>(), of = (id: number) => { let c = out.get(id); if (!c) out.set(id, (c = blank())); return c; };
  const play = events.filter((e) => e.period <= 4), byId = new Map(play.flatMap((e) => (e.id ? [[e.id, e] as const] : [])));
  play.forEach((e, i) => {
    if (!e.player) return;
    const c = of(e.player.id), at = e.location;
    if (e.pass?.aerial_won || e.shot?.aerial_won || e.clearance?.aerial_won || e.miscontrol?.aerial_won) c.aerial_won++;
    if (at && inBox(at) && /^(Pass|Shot|Dribble|Dispossessed|Miscontrol)$/.test(e.type.name)) c.box_touches++;
    const lost = () => { if (at && at[0] < 60) c.risky_losses++; };
    switch (e.type.name) {
      case "Shot": {
        const s = e.shot; if (!s) break;
        const pen = s.type.name === "Penalty", goal = s.outcome.name === "Goal";
        c.shots++; if (goal) c.goals++;
        if (!pen) { c.np_shots++; c.np_xg += s.statsbomb_xg; if (goal) c.np_goals++; if (ON_TARGET.test(s.outcome.name)) c.sot++; }
        const maker = s.key_pass_id ? byId.get(s.key_pass_id)?.player : undefined;
        if (maker) of(maker.id).xa += s.statsbomb_xg;
        // The last two actions by this team in the same move: completed passes, players beaten and fouls won.
        for (let j = i - 1, n = 0; j >= 0 && n < 2 && play[j].possession === e.possession; j--) {
          const a = play[j];
          if (a.team.name !== e.team.name || !a.player || !((a.type.name === "Pass" && !a.pass?.outcome) || (a.type.name === "Dribble" && a.dribble?.outcome?.name === "Complete") || a.type.name === "Foul Won")) continue;
          n++; of(a.player.id).sca++; if (goal) of(a.player.id).gca++;
        }
        break;
      }
      case "Pass": {
        const q = e.pass; if (!q || q.outcome?.name === "Injury Clearance" || q.outcome?.name === "Unknown") break;
        const ok = !q.outcome, long = (q.length ?? 0) >= 35, open = !RESTART.test(q.type?.name ?? "");
        c.passes++; if (ok) c.completed++;
        if (long) { c.long_passes++; if (ok) c.long_completed++; }
        if (q.cross) { c.crosses++; if (ok) c.crosses_completed++; }
        if (q.goal_assist) c.assists++;
        if (q.goal_assist || q.shot_assist) c.key_passes++;
        if (q.outcome?.name === "Pass Offside") break;
        if (ok && at && open) {
          if (progresses(at, q.end_location)) c.prog_passes++;
          if (at[0] < 80 && q.end_location[0] >= 80) c.third_passes++;
          if (!inBox(at) && inBox(q.end_location)) c.box_passes++;
          if (q.technique?.name === "Through Ball") c.through_balls++;
        }
        break;
      }
      case "Carry": if (at && e.carry) { const to = e.carry.end_location; if (progresses(at, to)) c.prog_carries++; if (at[0] < 80 && to[0] >= 80) c.third_carries++; if (!inBox(at) && inBox(to)) c.box_carries++; } break;
      case "Dribble": c.takeons++; if (e.dribble?.outcome?.name === "Complete") c.takeons_won++; break;
      case "Dispossessed": c.dispossessed++; lost(); break;
      case "Miscontrol": c.miscontrols++; lost(); break;
      case "Offside": c.offsides++; break;
      case "Duel": if (e.duel?.type?.name === "Aerial Lost") c.aerial_lost++; else if (e.duel?.type?.name === "Tackle") { c.tackles++; if (WON.test(e.duel.outcome?.name ?? "")) c.tackles_won++; } break;
      case "Interception": if (WON.test(e.interception?.outcome?.name ?? "")) c.interceptions++; break;
      case "Clearance": c.clearances++; break;
      case "Block": if (!e.block?.offensive) { c.blocks++; if (e.related_events?.some((id) => byId.get(id)?.type.name === "Shot")) c.shots_blocked++; } break;
      case "Ball Recovery": if (!e.ball_recovery?.recovery_failure) c.recoveries++; break;
      case "Dribbled Past": c.dribbled_past++; break;
      case "Foul Committed": c.fouls++; break;
      case "Pressure": {
        c.pressures++;
        // Worked if his team had the ball within five seconds.
        const t = seconds(e.timestamp);
        for (let j = i + 1; j < play.length && play[j].period === e.period && seconds(play[j].timestamp) - t <= 5; j++) if (play[j].possession_team.name === e.team.name) { c.pressures_won++; break; }
        break;
      }
      case "Error": {
        // StatsBomb only logs an error when it led to a shot. It cost a goal if the opponent's next shot, within 15 seconds, went in.
        c.errors++;
        const t = seconds(e.timestamp), next = play.slice(i + 1).find((x) => x.period !== e.period || seconds(x.timestamp) - t > 15 || (x.type.name === "Shot" && x.team.name !== e.team.name));
        if (next?.shot && next.period === e.period && seconds(next.timestamp) - t <= 15 && next.team.name !== e.team.name && next.shot.outcome.name === "Goal") c.errors_goal++;
        break;
      }
      case "Goal Keeper": {
        const kind = e.goalkeeper?.type?.name ?? "", how = e.goalkeeper?.outcome?.name ?? "";
        const shot = e.related_events?.map((id) => byId.get(id)).find((x) => x?.type.name === "Shot")?.shot;
        if (shot && ON_TARGET.test(shot.outcome.name)) {
          const pen = shot.type.name === "Penalty", goal = shot.outcome.name === "Goal";
          if (goal) c.conceded++;
          if (pen) { c.pens_faced++; if (!goal) c.pens_saved++; } else { c.sot_faced++; c.xg_faced += shot.statsbomb_xg; if (goal) c.np_conceded++; else c.saves++; }
        }
        if ((kind === "Collected" && !/fail|lost/i.test(how)) || kind === "Punch") c.claims++;
        if (kind === "Keeper Sweeper" && !/lost|fail/i.test(how)) { c.sweeps++; if (at && (at[0] > 18 || at[1] < 18 || at[1] > 62)) c.sweeps_out++; }
      }
    }
  });
  return out;
}

const clock = (t: string) => { const [m, s] = t.split(":").map(Number); return m + s / 60; };
/** The position someone played longest in this match, not just the one he started in. */
export function mainRole(spells: { position: string; from: string; to: string | null }[], end: number, name: (p: string) => Role | null): Role | null {
  const time = new Map<Role, number>();
  for (const s of spells) { const r = name(s.position); if (r) time.set(r, (time.get(r) ?? 0) + Math.max(0.01, (s.to ? clock(s.to) : end) - clock(s.from))); }
  return [...time].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
