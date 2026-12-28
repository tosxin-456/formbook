// Matching typed names to players. Runs in the browser, so it must not touch the database.
import { fold } from "../normalise.ts";
import type { Found } from "./find.ts";

export type Findable = Found & { words: string };
export interface PlayerFile { held: number; people: Findable[] }

/** Players are split into files by the first two letters of each part of their name. This picks the file for a search. */
export function fileFor(q: string): string | null {
  const longest = fold(q).split(" ").sort((a, b) => b.length - a.length)[0] ?? "";
  return longest.length < 2 ? null : longest.slice(0, 2);
}

/** Every word typed must start a word of the name. Exact names first, then those with the most on record. */
export function matchPlayers(people: Findable[], q: string, limit = 12): { players: Found[]; total: number } {
  const want = fold(q).split(" ").filter(Boolean);
  if (!want.length) return { players: [], total: 0 };
  const whole = want.join(" "), hits = people.filter((p) => { const w = p.words.split(/[ |]+/); return want.every((x) => w.some((y) => y.startsWith(x))); });
  const grade = (p: Found & { words: string }) => (p.words.split(" | ").includes(whole) ? 1000 : 0) + (p.words.split(/[ |]+/).includes(whole) ? 100 : 0) + (p.club && p.id.startsWith("wiki:") ? 20 : 0) + Math.min(50, 5 * p.lines.length + p.lines.reduce((s, l) => s + l.minutes, 0) / 200);
  return { players: hits.sort((a, b) => grade(b) - grade(a) || a.name.localeCompare(b.name)).slice(0, limit).map(({ words, ...p }) => { void words; return p; }), total: hits.length };
}
