// Finding clubs by the names people use, and spotting when a search names two of them.
import { getDb } from "./db.ts";
import { renamed } from "./clubs.ts";
import { fold } from "./normalise.ts";
import { matchTeams, splitPair as split, type TeamEntry, type TeamHit } from "./teamMatch.ts";

export type { TeamHit };

const NICKNAMES: Record<string, string> = {
  barca: "Barcelona", psg: "Paris SG", spurs: "Tottenham", "man u": "Man United", "man utd": "Man United", "man city": "Man City", bayern: "Bayern Munich", juve: "Juventus", inter: "Inter", atletico: "Ath Madrid", "atletico madrid": "Ath Madrid", gunners: "Arsenal", bvb: "Dortmund",
  gladbach: "M'gladbach", wolves: "Wolves", "red star belgrade": "Crvena Zvezda", bilbao: "Ath Bilbao", "athletic bilbao": "Ath Bilbao", sporting: "Sp Lisbon", "sporting lisbon": "Sp Lisbon", "real sociedad": "Sociedad", "inter milan": "Inter", "steaua bucharest": "FCSB", "dynamo kiev": "Dynamo Kyiv", "bayer leverkusen": "Leverkusen",
};

let kept: { stamp: string; list: TeamEntry[] } | null = null;
export function entries(): TeamEntry[] {
  const db = getDb();
  if (!db) return [];
  const stamp = String((db.prepare("SELECT (SELECT count(*) FROM teams) || '|' || COALESCE((SELECT max(date) FROM club_ratings), '') || '|' || (SELECT count(crest_url) FROM teams) AS v").get() as { v: string }).v);
  if (kept?.stamp === stamp) return kept.list;
  const old = renamed(db), by = new Map<number, TeamEntry>();
  for (const t of db.prepare(`SELECT t.id, t.name, t.display_name AS shown, t.country, t.crest_url AS crest, r.attack + r.defence AS strength FROM teams t LEFT JOIN club_ratings r ON r.team_id = t.id AND r.date = (SELECT max(date) FROM club_ratings) WHERE t.country <> 'International'`).all() as { id: number; name: string; shown: string; country: string; crest: string | null; strength: number | null }[])
    if (!old.has(t.id)) by.set(t.id, { id: t.id, name: t.shown, country: t.country, crest: t.crest, names: [...new Set([fold(t.shown), fold(t.name)])], weight: t.strength ?? -1.5 });
  for (const a of db.prepare("SELECT alias, team_id AS id FROM team_aliases").all() as { alias: string; id: number }[]) by.get(old.get(a.id) ?? a.id)?.names.push(a.alias);
  for (const [nick, name] of Object.entries(NICKNAMES)) { const e = [...by.values()].filter((x) => x.names.includes(fold(name))).sort((a, b) => b.weight - a.weight)[0]; e?.names.push(nick); }
  const list = [...by.values()];
  kept = { stamp, list };
  return list;
}

export const searchTeams = (raw: string, limit = 8): TeamHit[] => matchTeams(entries(), raw, limit);
export const splitPair = (raw: string, find: (q: string) => TeamHit[] = (q) => searchTeams(q, 5)) => split(raw, find);
