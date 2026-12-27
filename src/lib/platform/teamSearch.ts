// Finding clubs by the names people use, and spotting when a search names two of them.
import { getDb } from "./db.ts";
import { renamed } from "./clubs.ts";
import { fold, similarity } from "./normalise.ts";

export interface TeamHit { id: number; name: string; country: string; crest: string | null }
interface Entry extends TeamHit { names: string[]; weight: number }

const NICKNAMES: Record<string, string> = {
  barca: "Barcelona", psg: "Paris SG", spurs: "Tottenham", "man u": "Man United", "man utd": "Man United", "man city": "Man City", bayern: "Bayern Munich", juve: "Juventus", inter: "Inter", atletico: "Ath Madrid", "atletico madrid": "Ath Madrid", gunners: "Arsenal", bvb: "Dortmund",
  gladbach: "M'gladbach", wolves: "Wolves", "red star belgrade": "Crvena Zvezda", bilbao: "Ath Bilbao", "athletic bilbao": "Ath Bilbao", sporting: "Sp Lisbon", "sporting lisbon": "Sp Lisbon", "real sociedad": "Sociedad", "inter milan": "Inter", "steaua bucharest": "FCSB", "dynamo kiev": "Dynamo Kyiv", "bayer leverkusen": "Leverkusen",
};

let kept: { stamp: string; list: Entry[] } | null = null;
function entries(): Entry[] {
  const db = getDb();
  if (!db) return [];
  const stamp = String((db.prepare("SELECT (SELECT count(*) FROM teams) || '|' || COALESCE((SELECT max(date) FROM club_ratings), '') || '|' || (SELECT count(crest_url) FROM teams) AS v").get() as { v: string }).v);
  if (kept?.stamp === stamp) return kept.list;
  const old = renamed(db), by = new Map<number, Entry>();
  for (const t of db.prepare(`SELECT t.id, t.name, t.display_name AS shown, t.country, t.crest_url AS crest, r.attack + r.defence AS strength FROM teams t LEFT JOIN club_ratings r ON r.team_id = t.id AND r.date = (SELECT max(date) FROM club_ratings) WHERE t.country <> 'International'`).all() as { id: number; name: string; shown: string; country: string; crest: string | null; strength: number | null }[])
    if (!old.has(t.id)) by.set(t.id, { id: t.id, name: t.shown, country: t.country, crest: t.crest, names: [...new Set([fold(t.shown), fold(t.name)])], weight: t.strength ?? -1.5 });
  for (const a of db.prepare("SELECT alias, team_id AS id FROM team_aliases").all() as { alias: string; id: number }[]) by.get(old.get(a.id) ?? a.id)?.names.push(a.alias);
  for (const [nick, name] of Object.entries(NICKNAMES)) { const e = [...by.values()].filter((x) => x.names.includes(fold(name))).sort((a, b) => b.weight - a.weight)[0]; e?.names.push(nick); }
  const list = [...by.values()];
  kept = { stamp, list };
  return list;
}

function closeness(e: Entry, q: string, words: string[]): number {
  let best = 0;
  for (const n of e.names) {
    const parts = n.split(" ");
    const s = n === q ? 5 : n.startsWith(`${q} `) ? 4 : words.every((w) => parts.includes(w)) ? 3.5 : n.startsWith(q) ? 3 : words.every((w) => parts.some((p) => p.startsWith(w))) ? 2.5 : 0;
    if (s > best) best = s;
  }
  return best;
}

export function searchTeams(raw: string, limit = 8): TeamHit[] {
  const q = fold(raw), words = q.split(" ").filter(Boolean);
  if (!q) return [];
  const list = entries();
  let hits = list.map((e) => ({ e, s: closeness(e, q, words) })).filter((x) => x.s > 0);
  // Nothing fits as typed, so allow for a spelling slip.
  if (!hits.length && q.length >= 4) hits = list.map((e) => ({ e, s: Math.max(...e.names.map((n) => similarity(q, n))) })).filter((x) => x.s >= 0.6).map((x) => ({ e: x.e, s: x.s }));
  // The strongest club of the name is usually the one meant: Arsenal before Arsenal Tula.
  return hits.sort((a, b) => b.s + b.e.weight * 0.45 - (a.s + a.e.weight * 0.45)).slice(0, limit).map(({ e }) => ({ id: e.id, name: e.name, country: e.country, crest: e.crest }));
}

/** "Arsenal versus Barcelona", "arsenal v barca" and plain "arsenal barcelona" all name two teams. */
export function splitPair(raw: string, find: (q: string) => TeamHit[] = (q) => searchTeams(q, 5)): [TeamHit[], TeamHit[]] | null {
  const text = raw.trim(), parts = text.split(/\s+(?:v|vs|versus|against|x|-|–)\.?(?:\s+|$)/i);
  if (parts.length === 2 && parts[0].trim()) return [find(parts[0]), parts[1].trim() ? find(parts[1]) : []];
  const words = text.split(/\s+/);
  if (words.length < 2 || find(text).length) return null;
  for (let i = 1; i < words.length; i++) { const a = find(words.slice(0, i).join(" ")), b = find(words.slice(i).join(" ")); if (a.length && b.length) return [a, b]; }
  return null;
}
