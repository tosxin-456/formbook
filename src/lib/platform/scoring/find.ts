// Finds any player we hold by name, with his position and where he ranks in every competition on record.
import { listPlaces, showStat, SPOTS, STATS } from "../best.ts";
import { ROLE_NAMES, type Role } from "../squadRoles.ts";
import { fold } from "../normalise.ts";
import { all, one, untilNextImport } from "../queries.ts";
import { EVERY, getEntries, getPools } from "./data.ts";
import { MODELS, show, STAT, type Model } from "./metrics.ts";

export interface FoundLine { key: string; model: Model; job: string; where: string; pool: string; score: number | null; rank: number; of: number; by: string; value: string; minutes: number }
export interface Found { id: string; name: string; photo: string | null; nation: string | null; born: string | null; club: { name: string; crest: string | null; /** From an older record, so he may have moved since. */ old?: boolean } | null; position: string; record: string | null; lines: FoundLine[]; places: { href: string; label: string; job: string; rank: number; of: number; value: string; by: string; overall: boolean; scope: string }[] }

/** Without a score, a player is placed on the one recorded figure that says most about his job. */
const MAIN: Record<Model, string> = { GK: "teamPrevented", CB: "defActions", FB: "tackles", DM: "tackles", CM: "xa", AM: "xa", W: "allGoals", ST: "allGoals" };
const LINE: Record<string, string> = { GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" };

/** Rebuilt after an import. The lists behind it can be a minute behind while squads are still being read. */
const index = () => untilNextImport("player finder", () => {
  const out = new Map<string, Found & { words: string }>(), names = new Map<string, Set<string>>();
  const listKey = new Map<string, string>();
  const alias = (id: string, n: string) => { const s = names.get(id) ?? new Set(); s.add(fold(n)); names.set(id, s); };
  for (const r of all<Record<string, string | number | null>>("SELECT q.*, t.display_name AS club, t.crest_url AS crest FROM squad_players q JOIN teams t ON t.id = q.team_id")) {
    const id = r.page ? `wiki:${r.page}` : `squad:${r.team_id}:${r.idx}`, games = r.season_apps as number | null;
    alias(id, r.name as string); listKey.set(`${r.team_id}-${r.idx}`, id);
    out.set(id, { id, name: r.name as string, photo: r.photo as string | null, nation: r.country as string | null, born: r.born as string | null, club: { name: r.club as string, crest: r.crest as string | null }, position: (r.roles as string) || LINE[r.position as string] || "Position not recorded", record: games == null ? null : `${games} league ${games === 1 ? "game" : "games"} and ${r.season_goals ?? 0} ${r.season_goals === 1 ? "goal" : "goals"} this season${r.europe_apps ? `, ${r.europe_apps} in Europe with ${r.europe_goals ?? 0} ${r.europe_goals === 1 ? "goal" : "goals"}` : ""}`, lines: [], places: [], words: "" });
  }
  for (const p of [EVERY, ...getPools()]) {
    const l = getEntries(p.id);
    for (const e of l) {
      const id = e.person ?? `record:${e.id}`, m = MODELS.find((x) => x.id === e.model)!, stat = STAT.get(MAIN[e.model])!, mine = e.scored.marks[stat.id];
      alias(id, e.name);
      const f = out.get(id) ?? { id, name: e.name, photo: e.photo, nation: e.nation, born: e.born, club: e.clubs[0] ? { name: e.clubs[0].name, crest: e.clubs[0].crest, old: p.id !== "fpl" } : null, position: m.name, record: null, lines: [], places: [], words: "" };
      if (e.scored.rank != null) f.lines.push({ key: e.key, model: e.model, job: m.name, where: p.label, pool: p.id, score: e.scored.score, rank: e.scored.rank, of: e.scored.of, by: "Position score", value: `${e.scored.score!.toFixed(0)} out of 100`, minutes: e.minutes });
      else if (e.estimate != null) { const group = l.filter((x) => x.model === e.model && x.estimate != null); f.lines.push({ key: e.key, model: e.model, job: m.name, where: p.label, pool: p.id, score: null, rank: 1 + group.filter((x) => x.estimate! > e.estimate!).length, of: group.length, by: "Estimated", value: `${e.estimate.toFixed(0)} out of 100`, minutes: e.minutes }); }
      else if (mine) { const group = l.filter((x) => x.model === e.model && x.scored.marks[stat.id]); f.lines.push({ key: e.key, model: e.model, job: m.name, where: p.label, pool: p.id, score: null, rank: 1 + group.filter((x) => x.scored.marks[stat.id].value > mine.value).length, of: group.length, by: stat.name, value: show(stat, mine.value), minutes: e.minutes }); }
      out.set(id, f);
    }
  }
  // Everyone else who appears in a match or a scorers' list, even briefly.
  for (const r of all<Record<string, string | number | null>>("SELECT p.id, p.source, p.name, p.nation, p.position, p.photo_url AS photo, l.person, t.display_name AS club, t.crest_url AS crest FROM players p LEFT JOIN player_links l ON l.player_id = p.id LEFT JOIN teams t ON t.id = p.team_id")) {
    const joined = r.person && out.has(r.person as string) ? (r.person as string) : `record:${r.id}`;
    alias(joined, r.name as string); listKey.set(`#${r.id}`, joined);
    if (!out.has(joined)) out.set(joined, { id: joined, name: r.name as string, photo: r.photo as string | null, nation: r.nation as string | null, born: null, club: r.club ? { name: r.club as string, crest: r.crest as string | null, old: r.source !== "fpl" } : null, position: LINE[r.position as string] ?? "Position not recorded", record: null, lines: [], places: [], words: "" });
  }
  for (const p of listPlaces()) {
    const num = /^fpl-(\d+)$/.exec(p.key)?.[1] ?? /^(\d+)~/.exec(p.key)?.[1], f = out.get(listKey.get(num ? `#${num}` : p.key) ?? "");
    f?.places.push({ href: `/players/best?in=${encodeURIComponent(p.scope)}&position=${p.spot}&find=${encodeURIComponent(p.key)}#found`, label: p.label, job: ROLE_NAMES[p.spot as Role] ?? SPOTS.find((s) => s.id === p.spot)!.name, overall: !(p.spot in ROLE_NAMES), scope: p.scope, rank: p.rank, of: p.of, value: showStat(p.by, p.value), by: STATS[p.by].short });
  }
  for (const [id, f] of out) f.words = [...names.get(id)!].join(" | ");
  return [...out.values()];
});

/** Every word typed must start a word of the name. Exact names first, then those with the most on record. */
export function findPlayers(q: string, limit = 12): { players: Found[]; total: number; held: number } {
  const want = fold(q).split(" ").filter(Boolean), people = index();
  if (!want.length || !one("SELECT 1 FROM players LIMIT 1")) return { players: [], total: 0, held: people.length };
  const whole = want.join(" "), hits = people.filter((p) => { const w = p.words.split(/[ |]+/); return want.every((x) => w.some((y) => y.startsWith(x))); });
  const grade = (p: Found & { words: string }) => (p.words.split(" | ").includes(whole) ? 1000 : 0) + (p.words.split(/[ |]+/).includes(whole) ? 100 : 0) + (p.club && p.id.startsWith("wiki:") ? 20 : 0) + Math.min(50, 5 * p.lines.length + p.lines.reduce((s, l) => s + l.minutes, 0) / 200);
  return { players: hits.sort((a, b) => grade(b) - grade(a) || a.name.localeCompare(b.name)).slice(0, limit).map(({ words, ...p }) => { void words; return p; }), total: hits.length, held: people.length };
}
