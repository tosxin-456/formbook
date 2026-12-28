// Current squads from Wikipedia's documented API: shirt number, position, league games and goals for the club, and a freely licensed photo.
import { transaction, type Db } from "../db.ts";
import { fetchText } from "../http.ts";
import { fold, similarity } from "../normalise.ts";
import { COMPETITIONS } from "../registry.ts";
import { TITLES } from "./wikipediaTitles.ts";
import type { Run, Store } from "../store.ts";
import type { Line } from "../squadRoles.ts";

const SOURCE = "wikipedia", KEEP_DAYS = 7;
export interface SquadPlayer { shirt: number | null; name: string; position: Line | null; roles: string | null; nation: string | null; page: string | null; born: string | null; since: number | null; apps: number | null; goals: number | null; caps: number | null; capGoals: number | null; country: string | null; updated: string | null; photo: string | null; photoPage: string | null; seasonApps: number | null; europeApps: number | null; europeGoals: number | null; seasonGoals: number | null }

/** Finds every {{template}} whose name passes the test, minding templates inside templates. */
export function templates(text: string, name: RegExp): { name: string; body: string; at: number }[] {
  const out: { name: string; body: string; at: number }[] = [];
  for (let i = text.indexOf("{{"); i >= 0; i = text.indexOf("{{", i + 2)) {
    const head = /^\{\{\s*([^|{}\n]+)/.exec(text.slice(i, i + 80));
    if (!head || !name.test(head[1].trim())) continue;
    let depth = 0, j = i;
    for (; j < text.length; j++) { if (text.startsWith("{{", j)) { depth++; j++; } else if (text.startsWith("}}", j)) { depth--; j++; if (!depth) break; } }
    out.push({ name: head[1].trim(), body: text.slice(i + 2, j - 1), at: i });
  }
  return out;
}
/** Splits a template on its own pipes, not on those inside links or nested templates. */
export function fields(body: string): Record<string, string> {
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === "{{" || two === "[[") { depth++; i++; } else if (two === "}}" || two === "]]") { depth--; i++; } else if (body[i] === "|" && depth === 0) { parts.push(body.slice(from, i)); from = i + 1; }
  }
  parts.push(body.slice(from));
  const out: Record<string, string> = {};
  let n = 0;
  for (const p of parts.slice(1)) { const e = /^\s*([\w -]+?)\s*=([\s\S]*)$/.exec(p); if (e) out[e[1].toLowerCase()] = e[2].trim(); else out[String(++n)] = p.trim(); }
  return out;
}
/** Wiki markup to plain words. */
export function plain(raw: string | undefined): string {
  let s = (raw ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "").replace(/<br\s*\/?>/gi, ", ").replace(/<[^>]+>/g, "");
  for (let i = 0; i < 4 && s.includes("{{"); i++) s = s.replace(/\{\{([^{}]*)\}\}/g, (_, t: string) => {
    const p = t.split("|").map((x) => x.trim()), kind = p[0].toLowerCase(), args = p.slice(1).filter((x) => !/^\w+\s*=/.test(x));
    if (kind === "sortname") return `${args[0] ?? ""} ${args[1] ?? ""}`;
    if (/^(hlist|flatlist|plainlist|ubl|unbulleted list|ublist|cslist)$/.test(kind)) return (args.length ? args : p.slice(1)).join(", ");
    return /^(nowrap|nobr|small|ill|interlanguage link|lang)$/.test(kind) ? (kind === "lang" ? args[1] ?? "" : args[0] ?? "") : "";
  });
  return s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/'{2,}/g, "").replace(/^\*\s*/gm, ", ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "").replace(/(, )+/g, ", ").trim();
}
const link = (raw: string | undefined) => { const m = /\[\[([^\]|#]+)/.exec(raw ?? ""); return m ? m[1].trim().replace(/_/g, " ") : null; };
const whole = (raw: string | undefined) => { const m = /\d+/.exec(plain(raw).replace(/,/g, "")); return m ? +m[0] : null; };
const LINES: Record<string, Line> = { GK: "GKP", DF: "DEF", MF: "MID", FW: "FWD" };

export interface Listed { shirt: number | null; name: string; position: Line | null; nation: string | null; page: string | null }
/** The first-team list: the first squad table that isn't under a heading about loans, reserves or former players. */
export function parseSquad(text: string): Listed[] {
  const marks = templates(text, /^(e?fs2?|football squad2?|extended football squad)[ _](start|player|end)$/i);
  let list: Listed[] = [], skip = false;
  for (const t of marks) {
    const kind = t.name.toLowerCase().split(/[ _]/).pop();
    if (kind === "start") {
      const heads = [...text.slice(0, t.at).matchAll(/^={2,}\s*(.+?)\s*={2,}\s*$/gm)];
      skip = /loan|reserve|academy|youth|former|retired|women|under|notable|\bB\b|\bII\b|record|unregistered|out of|other players/i.test(heads.at(-1)?.[1] ?? "");
      list = [];
    } else if (kind === "end") { if (!skip && list.length >= 11) return list; } else if (!skip) {
      const f = fields(t.body), name = plain(f.name);
      if (name) list.push({ shirt: whole(f.no), name, position: LINES[(f.pos ?? "").trim().toUpperCase().slice(0, 2)] ?? null, nation: plain(f.nat) || null, page: link(f.name) });
    }
  }
  return !skip && list.length >= 11 ? list : [];
}

const total = (raw: string | undefined): number | null => { const m = /^(\d+)(?:\s*\(\s*(\d+)\s*\)|\s*\+\s*(\d+))?$/.exec(plain(raw)); return m ? +m[1] + +(m[2] ?? m[3] ?? 0) : null; };
export interface SeasonLine { page: string | null; name: string; apps: number; goals: number; europe: { apps: number; goals: number } | null }
const UEFA = /\b(Champions|Europa|Conference) League\b/;
/** The UEFA competitions a club is in this season, from the summary box on its season page. */
export function europeanCups(text: string): string[] {
  const box = text.slice(0, 6000).matchAll(/^\s*\|\s*cup\d+\s*=\s*(.*)$/gm);
  return [...new Set([...box].flatMap((m) => (/UEFA/.test(m[1]) ? UEFA.exec(m[1])?.[0] ?? [] : [])))];
}
/** League games and goals from a club's season page. The league is the first competition in the standard table; "7+1" means one of eight as a substitute. */
export function parseSeason(text: string): SeasonLine[] {
  const start = templates(text, /^efs start2?$/i)[0];
  if (!start || /cup|copa|coppa|coupe|pokal|taça|beker/i.test(plain(fields(start.body)["1"]))) return [];
  // Games in European competitions sit in their own columns. They are added together, and kept apart from the league.
  const head = fields(start.body), cups = Array.from({ length: 8 }, (_, i) => i + 1).filter((i) => i > 1 && /UEFA/.test(head[String(i)] ?? "") && UEFA.test(head[String(i)] ?? ""));
  const inEurope = (f: Record<string, string>) => { const l = cups.map((i) => ({ apps: total(f[String(2 * i - 1)]), goals: total(f[String(2 * i)]) })); return l.length && l.every((x) => x.apps != null && x.goals != null) ? { apps: l.reduce((t, x) => t + x.apps!, 0), goals: l.reduce((t, x) => t + x.goals!, 0) } : null; };
  return templates(text.slice(start.at), /^efs player\d?$/i).flatMap((t) => { const f = fields(t.body), apps = total(f["1"]), goals = total(f["2"]); return f.name && apps != null && goals != null ? [{ page: link(f.name), name: plain(f.name), apps, goals, europe: inEurope(f) }] : []; });
}

/** A wiki table as a plain grid, with cells that span several rows or columns repeated in each. */
export function grid(table: string): string[][] {
  const out: string[][] = [], held: { left: number; value: string }[] = [];
  for (const row of table.split(/^\|-.*$/m)) {
    const cells: string[] = [];
    for (const line of row.split("\n")) {
      if (/^[|!][^+}]/.test(line)) cells.push(...line.slice(1).split(line[0] === "!" ? /!!|\|\|/ : /\|\|/)); else if (cells.length && !/^(\{\||\|\+|\|\})/.test(line)) cells[cells.length - 1] += ` ${line}`;
    }
    if (!cells.length) continue;
    const r: string[] = [];
    const fill = () => { while (held[r.length]?.left > 0) { const h = held[r.length]; h.left--; r.push(h.value); } };
    for (const c of cells) {
      fill();
      const attrs = /^([^[{|]*?(?:rowspan|colspan|style|class|align|width|scope)\s*=[^[{|]*)\|(?!\|)/i.exec(c), n = (k: string) => Math.min(60, +(new RegExp(`${k}\\s*=\\s*"?\\s*(\\d+)`, "i").exec(attrs?.[1] ?? "")?.[1] ?? 1)), value = attrs ? c.slice(attrs[0].length) : c;
      for (let i = n("colspan"); i > 0; i--) { held[r.length] = { left: n("rowspan") - 1, value }; r.push(value); }
    }
    fill();
    out.push(r);
  }
  return out;
}
/** This season's league games and goals from the career table on a player's own page. */
export function parseCareer(text: string, season: string, club: string): Pick<SeasonLine, "apps" | "goals" | "europe"> | null {
  const at = text.search(/^=+\s*Career statistics/im), from = text.indexOf("{|", at), end = text.indexOf("\n|}", from);
  if (at < 0 || from < 0 || end < 0) return null;
  const g = grid(text.slice(from, end).replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "")), head = g.findIndex((r) => r.some((c) => plain(c) === "Apps")), names = g[head]?.map((c) => plain(c)) ?? [], a = names.indexOf("Apps");
  if (head < 0 || !/^Goals/.test(names[a + 1] ?? "")) return null;
  const key = (s: string) => fold(s.replace(/\(.*?\)/g, "")), row = g.slice(head + 1).find((r) => r.slice(0, a).some((c) => plain(c).startsWith(season)) && r.slice(0, a).some((c) => link(c) === club || key(plain(c)) === key(club) || (plain(c).length > 3 && !/\d{4}/.test(plain(c)) && similarity(plain(c), club) >= 0.8)));
  const apps = total(row?.[a]?.replace(/\{\{efn[\s\S]*$/i, "")), goals = total(row?.[a + 1]?.replace(/\{\{efn[\s\S]*$/i, ""));
  const e = head ? g[head - 1].findIndex((c, i) => i > a + 1 && /^(continental|europe|uefa)/i.test(plain(c)) && names[i] === "Apps") : -1, cell = (i: number) => total(row?.[i]?.replace(/\{\{(efn|refn)[\s\S]*$/i, "")), ea = e < 0 ? null : cell(e), eg = e < 0 ? null : cell(e + 1);
  return apps == null || goals == null ? null : { apps, goals, europe: ea == null || eg == null ? null : { apps: ea, goals: eg } };
}

/** What a player's own page says about his time at this club. */
export function parsePlayer(text: string, club: string): Pick<SquadPlayer, "roles" | "born" | "since" | "apps" | "goals" | "caps" | "capGoals" | "country" | "updated"> {
  const none = { roles: null, born: null, since: null, apps: null, goals: null, caps: null, capGoals: null, country: null, updated: null };
  const box = templates(text, /^infobox (football|soccer)( biography| player)?/i)[0];
  if (!box) return none;
  const f = fields(box.body), b = /birth[ -]date[^|}]*\|(?:[^}]*?\|)?\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(f.birth_date ?? "");
  const now = (prefix: string, test: (link: string | null, raw: string) => boolean) => {
    for (let i = 40; i > 0; i--) {
      const years = plain(f[`${prefix}years${i}`]), where = f[prefix ? `${prefix}team${i}` : `clubs${i}`];
      if (where && /[–-]\s*(present)?$/i.test(years) && test(link(where), where)) return { since: whole(years), apps: whole(f[`${prefix}caps${i}`]), goals: whole(f[`${prefix}goals${i}`]), name: plain(where) };
    }
    return null;
  };
  const c = now("", (l) => l === club), n = now("national_", (_, raw) => !/under|U-?\d\d|olympic|Basque|Catalonia|\bB\b/i.test(plain(raw) + raw.replace(/\[\[|\]\]/g, "")));
  return { roles: plain(f.position) || null, born: b ? `${b[1]}-${b[2].padStart(2, "0")}-${b[3].padStart(2, "0")}` : null, since: c?.since ?? null, apps: c?.apps ?? null, goals: c?.goals ?? null, caps: n?.apps ?? null, capGoals: n?.goals ?? null, country: n?.name ?? null, updated: plain(f.club_update).match(/\d{1,2} \w+ \d{4}/)?.[0] ?? null };
}

interface Page { title: string; missing?: boolean; revisions?: { slots: { main: { content: string } } }[]; thumbnail?: { source: string }; pageimage?: string }
interface Answer { error?: { code: string; info: string }; continue?: Record<string, string>; query?: { pages?: Page[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] } }
export async function ask(db: Db, params: Record<string, string>): Promise<Answer> {
  for (let i = 0; ; i++) {
    const a = JSON.parse(await fetchText(db, SOURCE, `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`, { gapMs: 1000, attempts: 6 })) as Answer;
    if (!a.error) return a;
    if (i >= 3 || !/busy|maxlag|ratelimited/.test(a.error.code)) throw new Error(a.error.info);
    await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
  }
}
export const content = (p: Page | undefined) => p?.revisions?.[0]?.slots.main.content ?? "";

/** Whether a page is this club's own. The name has to fit and the page has to place it in the right country. */
export function isClubPage(title: string, intro: string, club: string, country: string): boolean {
  if (/women|femen|feminin|ladies|season|youth|academy|reserves|\bW\.?F\.?C|\(w\)|\bB$|\bII$| Atl[eè]tic$|list of/i.test(title) || !/\{\{\s*infobox (football|soccer) club/i.test(intro)) return false;
  const f = fields(templates(intro, /^infobox (football|soccer) club/i)[0]?.body ?? ""), place = country === "USA" ? /United States|U\.S\.|Canada/ : country === "Czechia" ? /Czech/ : country === "Turkey" ? /Turk|Türk/ : new RegExp(country);
  if (!place.test(intro)) return false;
  const want = fold(club).split(" ").filter((t) => t.length > 1);
  const strict = [title, plain(f.clubname), plain(f.fullname), plain(f["short name"] ?? f.short_name), plain(f["short_name(s)"])].filter(Boolean);
  if (strict.some((n) => similarity(club, n) >= 0.8 || want.every((t) => fold(n).split(" ").includes(t)))) return true;
  return plain(f.nickname).split(",").some((n) => fold(n).replace(/^(the|os|los|les|i|die) /, "") === fold(club));
}

export async function fetchSquad(db: Db, club: string, country: string, stored = club, season = ""): Promise<{ page: string; players: SquadPlayer[]; seasonFrom: string | null; europe: string[] } | null> {
  const known = TITLES[country]?.[stored];
  let page: string | null = known ?? null;
  for (const q of known ? [] : [`${club} football club ${country} hastemplate:"Football squad player"`, `${club} football club ${country} hastemplate:"Infobox football club"`, `intitle:"${club}" ${country} hastemplate:"Infobox football club"`]) {
    const found = (await ask(db, { generator: "search", gsrlimit: "8", gsrsearch: q, prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0" })).query?.pages ?? [];
    const ranked = (found as (Page & { index?: number })[]).filter((p) => isClubPage(p.title, content(p), club, country)).sort((a, b) => (a.index ?? 9) - (b.index ?? 9));
    if (ranked[0]) { page = ranked[0].title; break; }
  }
  if (!page) return null;
  const whole = await ask(db, { titles: season ? `${page}|${season} ${page} season` : page, prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1" }), both = whole.query?.pages ?? [], year = both.find((p) => /\bseason$/.test(p.title) && !p.missing), body = both.find((p) => !/\bseason$/.test(p.title)), list = parseSquad(content(body));
  page = body?.title ?? page;
  const cups = europeanCups(content(year)), table = parseSeason(content(year)), whole2 = !!season && table.filter((t) => t.apps > 0).length < 8;
  const pages = new Map<string, Page>(), moved = new Map<string, string>(), titles = [...new Set(list.map((p) => p.page).filter((t): t is string => !!t))];
  for (let i = 0; i < titles.length; i += 40) {
    let more: Record<string, string> | undefined = {};
    for (let guard = 0; more && guard < 12; guard++) {
      const a: Answer = await ask(db, { titles: titles.slice(i, i + 40).join("|"), prop: "revisions|pageimages", rvprop: "content", rvslots: "main", ...(whole2 ? {} : { rvsection: "0" }), piprop: "thumbnail|name", pithumbsize: "240", pilimit: "50", redirects: "1", ...more });
      for (const r of [...(whole.query?.normalized ?? []), ...(a.query?.normalized ?? []), ...(a.query?.redirects ?? [])]) moved.set(r.from, r.to);
      for (const p of a.query?.pages ?? []) pages.set(p.title, { ...pages.get(p.title), ...p });
      more = a.continue;
    }
  }
  const resolve = (t: string) => { let x = t; for (let i = 0; i < 3 && moved.has(x); i++) x = moved.get(x)!; return x; };
  const players = list.map((l): SquadPlayer => {
    const p = l.page ? pages.get(resolve(l.page)) : undefined, own = p && !p.missing;
    const hit = whole2 ? (own ? parseCareer(content(p), season, page!) : null) : table.find((t) => (t.page && l.page ? resolve(t.page) === resolve(l.page) : fold(t.name) === fold(l.name))) ?? null;
    return { ...l, seasonApps: hit?.apps ?? null, seasonGoals: hit?.goals ?? null, europeApps: cups.length ? hit?.europe?.apps ?? null : null, europeGoals: cups.length ? hit?.europe?.goals ?? null : null, page: own ? p.title : null, ...parsePlayer(own ? content(p) : "", page!), photo: own ? p.thumbnail?.source.split("?")[0] ?? null : null, photoPage: own && p.thumbnail && p.pageimage ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(p.pageimage)}` : null };
  });
  return { page, players, seasonFrom: !players.some((p) => p.seasonApps != null) ? null : whole2 ? "players" : year!.title, europe: cups };
}

const waiting = new Map<number, Promise<void>>();
/** Makes sure a club's squad is stored and less than a week old. Two visitors at once share one request. */
export function ensureSquad(db: Db, teamId: number): Promise<void> {
  const have = db.prepare("SELECT fetched_at, status, season, europe FROM squads WHERE team_id = ?").get(teamId) as { fetched_at: string; status: string; season: string | null; europe: string | null } | undefined;
  // A build or the public copy shows the squads it was given. Only the computer holding the original keeps them fresh.
  if (have && (process.env.VERCEL || process.env.NEXT_PHASE === "phase-production-build")) return Promise.resolve();
  if (have?.season != null && have.europe != null && Date.now() - Date.parse(have.fetched_at) < (have.status === "ok" ? KEEP_DAYS : 1) * 86_400_000) return Promise.resolve();
  const running = waiting.get(teamId);
  if (running) return running;
  const job = (async () => {
    const t = db.prepare("SELECT country, name, display_name AS club FROM teams WHERE id = ?").get(teamId) as { country: string; name: string; club: string } | undefined;
    if (!t || t.country === "International") return;
    const s = (db.prepare("SELECT max(f.season) AS s FROM fixtures f JOIN competitions c ON c.id = f.competition_id WHERE (f.home_id = ?1 OR f.away_id = ?1) AND c.country NOT IN ('Europe', 'International')").get(teamId) as { s: string | null }).s ?? "";
    const got = await fetchSquad(db, t.club, t.country, t.name, s.replace("-", "–")), now = new Date().toISOString();
    transaction(db, () => {
      // A page that lost its squad table for a day shouldn't wipe the squad we already have.
      if (have && !got?.players.length) { db.prepare("UPDATE squads SET fetched_at = ?, season = ?, europe = COALESCE(europe, '') WHERE team_id = ?").run(now, s, teamId); return; }
      db.prepare("DELETE FROM squad_players WHERE team_id = ?").run(teamId);
      db.prepare("INSERT OR REPLACE INTO squads (team_id, status, page, fetched_at, season, season_from, europe) VALUES (?, ?, ?, ?, ?, ?, ?)").run(teamId, !got ? "no-page" : got.players.length ? "ok" : "no-squad", got?.page ?? null, now, s, got?.seasonFrom ?? null, got?.europe.join(" and ") ?? "");
      const ins = db.prepare("INSERT INTO squad_players (team_id, idx, shirt, name, position, roles, nation, page, born, since, apps, goals, caps, cap_goals, country, updated, photo, photo_page, season_apps, season_goals, europe_apps, europe_goals) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      got?.players.forEach((p, i) => ins.run(teamId, i, p.shirt, p.name, p.position, p.roles, p.nation, p.page, p.born, p.since, p.apps, p.goals, p.caps, p.capGoals, p.country, p.updated, p.photo, p.photoPage, p.seasonApps, p.seasonGoals, p.europeApps, p.europeGoals));
      const at = db.prepare("UPDATE sources SET status = 'ok', note = NULL, last_attempt = ?, last_success = ? WHERE id = ?");
      at.run(now, now, SOURCE);
    });
  })().finally(() => waiting.delete(teamId));
  waiting.set(teamId, job);
  return job;
}

/** Every top flight, the biggest leagues first so they are there soonest. */
const FIRST = ["ENG1", "ESP1", "ITA1", "GER1", "FRA1", "POR1", "NED1", "BRA", "ARG", "TUR1", "BEL1", "SCO1", "USA", "MEX"];
const LEAGUES = [...FIRST, ...COMPETITIONS.filter((c) => c.tier === 1 && !FIRST.includes(c.id)).map((c) => c.id)];

export async function syncSquads(store: Store, run: Run): Promise<void> {
  const db = store.db, find = db.prepare(`SELECT DISTINCT t.id, t.display_name AS name FROM fixtures f JOIN teams t ON t.id IN (f.home_id, f.away_id)
    WHERE f.competition_id = ? AND f.season = (SELECT max(season) FROM fixtures WHERE competition_id = ?1) ORDER BY t.name`), teams = LEAGUES.flatMap((c) => find.all(c) as { id: number; name: string }[]);
  // One at a time: Wikipedia asks automated readers not to send requests side by side.
  for (const t of teams) {
      run.read++;
      try { await ensureSquad(db, t.id); } catch (err) { run.failed++; run.log("warn", `${t.name}: ${err instanceof Error ? err.message : err}`); continue; }
      const s = db.prepare("SELECT status, page, (SELECT count(*) FROM squad_players p WHERE p.team_id = s.team_id) AS n FROM squads s WHERE team_id = ?").get(t.id) as { status: string; page: string | null; n: number } | undefined;
      if (s?.status === "ok") run.updated++; else run.log("warn", `${t.name}: ${s?.status === "no-page" ? "no page found" : `no squad list on ${s?.page}`}`);
  }
  run.log("info", `${run.updated} of ${teams.length} squads stored`);
}
