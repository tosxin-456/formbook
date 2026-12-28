// Finding clubs by the names people use, and spotting when a search names two of them. Runs in the browser too, so no database here.
import { fold, similarity } from "./normalise.ts";

export interface TeamHit { id: number; name: string; country: string; crest: string | null }
export interface TeamEntry extends TeamHit { names: string[]; weight: number }

function closeness(e: TeamEntry, q: string, words: string[]): number {
  let best = 0;
  for (const n of e.names) {
    const parts = n.split(" ");
    const s = n === q ? 5 : n.startsWith(`${q} `) ? 4 : words.every((w) => parts.includes(w)) ? 3.5 : n.startsWith(q) ? 3 : words.every((w) => parts.some((p) => p.startsWith(w))) ? 2.5 : 0;
    if (s > best) best = s;
  }
  return best;
}

export function matchTeams(list: TeamEntry[], raw: string, limit = 8): TeamHit[] {
  const q = fold(raw), words = q.split(" ").filter(Boolean);
  if (!q) return [];
  let hits = list.map((e) => ({ e, s: closeness(e, q, words) })).filter((x) => x.s > 0);
  // Nothing fits as typed, so allow for a spelling slip.
  if (!hits.length && q.length >= 4) hits = list.map((e) => ({ e, s: Math.max(...e.names.map((n) => similarity(q, n))) })).filter((x) => x.s >= 0.6).map((x) => ({ e: x.e, s: x.s }));
  // The strongest club of the name is usually the one meant: Arsenal before Arsenal Tula.
  return hits.sort((a, b) => b.s + b.e.weight * 0.45 - (a.s + a.e.weight * 0.45)).slice(0, limit).map(({ e }) => ({ id: e.id, name: e.name, country: e.country, crest: e.crest }));
}

/** "Arsenal versus Barcelona", "arsenal v barca" and plain "arsenal barcelona" all name two teams. */
export function splitPair(raw: string, find: (q: string) => TeamHit[]): [TeamHit[], TeamHit[]] | null {
  const text = raw.trim(), parts = text.split(/\s+(?:v|vs|versus|against|x|-|–)\.?(?:\s+|$)/i);
  if (parts.length === 2 && parts[0].trim()) return [find(parts[0]), parts[1].trim() ? find(parts[1]) : []];
  const words = text.split(/\s+/);
  if (words.length < 2 || find(text).length) return null;
  for (let i = 1; i < words.length; i++) { const a = find(words.slice(0, i).join(" ")), b = find(words.slice(i).join(" ")); if (a.length && b.length) return [a, b]; }
  return null;
}

/** What a search box shows. When the text names two teams, the likeliest pairings come first. */
export function answerTeams(list: TeamEntry[], q: string): { teams: TeamHit[]; pairs: { home: TeamHit; away: TeamHit }[] } {
  const two = splitPair(q, (x) => matchTeams(list, x, 5));
  if (!two) return { teams: matchTeams(list, q), pairs: [] };
  const [a, b] = two;
  return { teams: b.length ? [] : a, pairs: a.slice(0, 2).flatMap((x) => b.slice(0, 3).map((y) => ({ home: x, away: y }))).filter((p) => p.home.id !== p.away.id).slice(0, 5) };
}
