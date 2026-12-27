// Shared by the importer and the pages: what each position is called and who lines up against whom.
export const ROLES = [
  ["GK", "Goalkeeper"], ["RB", "Right-back"], ["CB", "Centre-back"], ["LB", "Left-back"], ["DM", "Defensive midfield"], ["CM", "Central midfield"], ["AM", "Attacking midfield"], ["RW", "Right wing"], ["LW", "Left wing"], ["ST", "Striker"],
] as const;
export type Role = (typeof ROLES)[number][0];
export type Line = "GKP" | "DEF" | "MID" | "FWD";
export const ROLE_NAMES = Object.fromEntries(ROLES) as Record<Role, string>;

/** Reads "Right winger, attacking midfielder" into roles, main one first. */
export function rolesFrom(text: string | null, line: Line | null): Role[] {
  const out: Role[] = [], add = (...r: Role[]) => { for (const x of r) if (!out.includes(x)) out.push(x); };
  const parts = (text ?? "").toLowerCase().replace(/[‐‑–-]/g, " ").split(/[,/;·•\n]| and | or /).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const sides = (p: string, l: Role, r: Role) => (/left/.test(p) ? add(l) : /right/.test(p) ? add(r) : line === "GKP" ? undefined : add(r, l));
  for (const p of parts) {
    if (/keeper/.test(p)) add("GK");
    else if (/(centre|center|central) ?(back|half|defender)|sweeper/.test(p)) add("CB");
    else if (/back/.test(p)) sides(p, "LB", "RB");
    else if (/wing|(left|right) (midfield|forward)|wide/.test(p)) sides(p, "LW", "RW");
    else if (/(defensive|holding) mid/.test(p)) add("DM");
    else if (/(attacking|offensive) mid|playmaker|second striker/.test(p)) add("AM");
    else if (/midfield/.test(p)) add("CM");
    else if (/striker|forward|false/.test(p)) add("ST");
    // Just "defender" means any place in the back line.
    else if (/defender/.test(p)) add("CB", "RB", "LB");
  }
  const lines: Record<Line, Role[]> = { GKP: ["GK"], DEF: ["CB", "RB", "LB"], MID: ["CM", "DM", "AM", "RW", "LW"], FWD: ["ST", "RW", "LW", "AM"] };
  if (!line) return out;
  // The club's own page says which line he plays in, so a role from that line goes first.
  const first = out.find((r) => lines[line].includes(r));
  if (!first) return out.length ? out : [lines[line][0]];
  return [first, ...out.filter((r) => r !== first)];
}

export interface Pairing<T> { role: Role; pairs: [T | null, T | null][] }
/** How many of each position a team usually starts with. */
export const STARTERS: Partial<Record<Role, number>> = { CB: 2, CM: 2 };
const MIRROR: Partial<Record<Role, Role>> = { RW: "LW", LW: "RW", RB: "LB", LB: "RB" };
/** Gives every player exactly one place. The list must already be in order of importance. */
export function placeSquad<T extends { roles: Role[] }>(squad: T[]): Map<Role, T[]> {
  const at = new Map<Role, T[]>(ROLES.map(([r]) => [r, []]));
  const both: T[] = [];
  // "Winger" without a side can fill either, so those go wherever the squad is thinner, once the others are placed.
  for (const p of squad) { const r = p.roles[0]; if (!r) continue; if (MIRROR[r] && p.roles[1] === MIRROR[r]) both.push(p); else at.get(r)!.push(p); }
  for (const p of both) { const r = p.roles[0], m = MIRROR[r]!; at.get(at.get(m)!.length < at.get(r)!.length ? m : r)!.push(p); }
  const rank = new Map(squad.map((p, i) => [p, i]));
  for (const l of at.values()) l.sort((a, b) => rank.get(a)! - rank.get(b)!);
  // An empty position is covered by a spare player who also plays there. He moves; he isn't listed twice.
  for (const [r, l] of at) {
    if (l.length) continue;
    for (const p of squad) {
      const from = [...at].find(([, x]) => x.includes(p));
      if (!from || !p.roles.includes(r) || from[1].indexOf(p) < (STARTERS[from[0]] ?? 1)) continue;
      from[1].splice(from[1].indexOf(p), 1); l.push(p);
      break;
    }
  }
  return at;
}

export interface Pairing<T> { role: Role; pairs: [T | null, T | null][] }
/** Pairs both squads position by position. */
export function pairByRole<T extends { roles: Role[] }>(home: T[], away: T[]): Pairing<T>[] {
  const x = placeSquad(home), y = placeSquad(away);
  return ROLES.map(([role]) => { const h = x.get(role)!, a = y.get(role)!; return { role, pairs: Array.from({ length: Math.max(h.length, a.length) }, (_, k): [T | null, T | null] => [h[k] ?? null, a[k] ?? null]) }; }).filter((r) => r.pairs.length);
}
export function pairByShirt<T extends { shirt: number | null }>(home: T[], away: T[]): { shirt: number; pair: [T | null, T | null] }[] {
  const n = [...new Set([...home, ...away].map((p) => p.shirt).filter((s): s is number => s != null))].sort((a, b) => a - b), at = (l: T[], s: number) => l.find((p) => p.shirt === s) ?? null;
  return n.map((shirt) => ({ shirt, pair: [at(home, shirt), at(away, shirt)] as [T | null, T | null] })).sort((a, b) => Number(!a.pair[0] || !a.pair[1]) - Number(!b.pair[0] || !b.pair[1]) || a.shirt - b.shirt);
}

/** Puts a player in a place. If he already held another one, the two change over, so nobody is ever in two places. */
export function swapInto(places: Record<string, number | null>, key: string, player: number): Record<string, number | null> {
  const out = { ...places }, from = Object.keys(places).find((k) => places[k] === player);
  if (from) out[from] = places[key] ?? null;
  out[key] = player;
  return out;
}
