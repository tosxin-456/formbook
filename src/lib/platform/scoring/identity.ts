// Decides which provider records belong to the same person. A shared name is never enough on its own.
import { transaction, type Db } from "../db.ts";
import { fold, similarity } from "../normalise.ts";

export interface Candidate { key: string; name: string; nation: string | null; born: string | null; team: number | null; line: string | null }
export interface Verdict { key: string | null; evidence: string }
const LINES = ["GKP", "DEF", "MID", "FWD"];
const near = (a: string | null, b: string | null) => { if (!a || !b) return true; const x = LINES.indexOf(a), y = LINES.indexOf(b); return x === y || (x > 0 && y > 0 && Math.abs(x - y) === 1); };
const ALIAS: Record<string, string> = { "cote divoire": "ivory coast", "cote d ivoire": "ivory coast", "czech republic": "czechia", "korea south": "south korea", "congo kinshasa": "dr congo", "congo dr": "dr congo", "cape verde islands": "cape verde", "united states of america": "united states", usa: "united states", turkiye: "turkey", "iran islamic republic of": "iran", "macedonia republic of": "north macedonia", "venezuela bolivarian republic": "venezuela", "tanzania united republic of": "tanzania", "republic of ireland": "ireland", "congo brazzaville": "congo" };
export const country = (s: string | null): string | null => { if (!s) return null; const f = fold(s); return ALIAS[f] ?? f; };
export function sameName(a: string, b: string): boolean {
  const x = fold(a).split(" ").filter(Boolean), y = fold(b).split(" ").filter(Boolean);
  if (x.join(" ") === y.join(" ")) return true;
  if (x.length < 2 || y.length < 2) return false;
  // A longer form of the same name: every word of the shorter one appears in the longer, first name included.
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return (s[0] === l[0] && s.every((w) => l.includes(w))) || similarity(a, b) >= 0.93;
}

/** One source's midfielder is often another's forward, wingers above all. */
const WIDE = ["MIDFWD", "FWDMID"];
const words = (s: string) => fold(s.replace(/\./g, " ")).split(" ").filter(Boolean);
/** "Saliba" or "B.Fernandes": every word of the short name is in the long one, or is the first letter of one. Only safe inside one club. */
export function shortFor(short: string, long: string): boolean {
  const s = words(short), l = words(long);
  return s.some((w) => w.length > 1) && s.every((w) => (w.length === 1 ? l.some((x) => x.startsWith(w)) : l.includes(w)));
}

/** Needs the name and one more thing that agrees: the same club at the same time, the same birthday, or the same country and part of the pitch. */
export function identify(p: Omit<Candidate, "key"> & { sameTime: boolean; season?: number }, pool: Candidate[]): Verdict {
  const named = pool.filter((c) => sameName(p.name, c.name) || (p.sameTime && p.team != null && p.team === c.team && (p.line === c.line || WIDE.includes(`${p.line}${c.line}`)) && shortFor(p.name, c.name)));
  if (!named.length) return { key: null, evidence: "No one of this name in another source" };
  const fits = named.flatMap((c) => {
    if (p.born && c.born) return p.born === c.born ? [{ c, why: "same name and date of birth", w: 3 }] : [];
    if (p.season && c.born) { const age = p.season - +c.born.slice(0, 4); if (age < 15 || age > 43) return []; }
    if (!near(p.line, c.line)) return [];
    if (p.sameTime && p.team != null && p.team === c.team) return [{ c, why: "same name, club and season", w: 2 }];
    if (p.nation && c.nation && country(p.nation) === country(c.nation)) return [{ c, why: "same name, country and part of the pitch, and the right age", w: 1 }];
    return [];
  }).sort((a, b) => b.w - a.w);
  if (!fits.length) return { key: null, evidence: "Shares a name with someone, but nothing else agrees" };
  if (fits.length > 1 && fits[1].w === fits[0].w) return { key: null, evidence: "Two people fit equally well, so neither was chosen" };
  return { key: fits[0].c.key, evidence: fits[0].why[0].toUpperCase() + fits[0].why.slice(1) };
}

/** Rebuilds every link. Keys come from the providers' own ids, so they stay the same from one run to the next. */
export function linkPlayers(db: Db): { people: number; linked: number; alone: number; unsure: number } {
  type R = Record<string, string | number | null>;
  const all = (q: string) => db.prepare(q).all() as R[], now = new Date().toISOString();
  // Squad lists give a three-letter code; the country's name is learnt from capped players who share the code.
  const votes = new Map<string, Map<string, number>>();
  for (const r of all("SELECT nation, country, count(*) AS n FROM squad_players WHERE nation IS NOT NULL AND country IS NOT NULL GROUP BY 1, 2")) { const m = votes.get(r.nation as string) ?? new Map(); m.set(r.country as string, r.n as number); votes.set(r.nation as string, m); }
  const names = new Map([...votes].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  const squads = new Map<string, Candidate>();
  for (const r of all("SELECT * FROM squad_players WHERE page IS NOT NULL")) if (!squads.has(`wiki:${r.page}`)) squads.set(`wiki:${r.page}`, { key: `wiki:${r.page}`, name: r.name as string, nation: (r.country as string) ?? names.get(r.nation as string) ?? null, born: r.born as string | null, team: r.team_id as number, line: r.position as string | null });
  const pool = [...squads.values()], index = new Map<string, Candidate[]>();
  for (const c of pool) for (const w of new Set(fold(c.name).split(" "))) { const l = index.get(w); if (l) l.push(c); else index.set(w, [c]); }
  const last = new Map(all("SELECT e.player_id AS id, max(substr(f.date, 1, 4)) AS y FROM player_event e JOIN fixtures f ON f.id = e.fixture_id GROUP BY 1").map((r) => [r.id as number, +(r.y as string)]));
  const taken = new Map<string, { id: number; source: string; evidence: string }[]>(), out: { id: number; key: string; evidence: string; p: R }[] = [];
  let unsure = 0;
  for (const p of all("SELECT id, source, source_ref, name, team_id, position, nation, born FROM players")) {
    const near = [...new Set(words(p.name as string).flatMap((w) => index.get(w) ?? []))];
    const v = identify({ name: p.name as string, nation: p.nation as string | null, born: p.born as string | null, team: p.team_id as number | null, line: p.position as string | null, sameTime: p.source !== "statsbomb", season: last.get(p.id as number) }, near);
    if (!v.key && !v.evidence.startsWith("No one")) unsure++;
    if (v.key) taken.set(v.key, [...(taken.get(v.key) ?? []), { id: p.id as number, source: p.source as string, evidence: v.evidence }]);
    out.push({ id: p.id as number, key: v.key ?? `${p.source}:${p.source_ref}`, evidence: v.key ? v.evidence : v.evidence, p });
  }
  // One provider never lists the same man twice, so two of its records claiming one person means at least one is wrong.
  for (const [key, l] of taken) for (const src of new Set(l.map((x) => x.source))) { const same = l.filter((x) => x.source === src); if (same.length > 1) for (const x of same) { const o = out.find((y) => y.id === x.id)!; o.key = `${o.p.source}:${o.p.source_ref}`; o.evidence = `Two records from one source both looked like ${key.slice(5)}, so neither was joined`; unsure++; } }
  transaction(db, () => {
    db.exec("DELETE FROM player_links"); db.exec("DELETE FROM people");
    const person = db.prepare("INSERT OR IGNORE INTO people VALUES (?, ?, ?, ?, ?)"), link = db.prepare("INSERT INTO player_links VALUES (?, ?, ?, ?)");
    for (const c of pool) person.run(c.key, c.name, c.born, c.nation, now);
    for (const o of out) { person.run(o.key, o.p.name as string, o.p.born as string | null, o.p.nation as string | null, now); link.run(o.id, o.key, o.evidence, now); }
  });
  const linked = out.filter((o) => o.key.startsWith("wiki:")).length;
  return { people: (db.prepare("SELECT count(*) AS n FROM people").get() as { n: number }).n, linked, alone: out.length - linked, unsure };
}
