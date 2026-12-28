// European matches from Wikipedia's season pages, for seasons openfootball hasn't published yet.
import type { Db } from "../db.ts";
import { fold, seasonStartYear } from "../normalise.ts";
import { EUROPE } from "../registry.ts";
import type { Run, Store } from "../store.ts";
import { addCups, countryOf, saveCup, seasonName, type CupMatch } from "./europe.ts";
import { ask, content, fields, plain, templates } from "./wikipedia.ts";

type Side = { name: string; page: string | null; code: string };
export type WikiMatch = CupMatch & { homePage: string | null; awayPage: string | null };

const ROUNDS: [RegExp, string][] = [[/play-?offs?/i, "Play-off"], [/round of 32/i, "Round of 32"], [/round of 16/i, "Round of 16"], [/quarter-?finals?/i, "Quarter-final"], [/semi-?finals?/i, "Semi-final"], [/^final$/i, "Final"], [/^matchday/i, "League phase"]];

function side(raw: string | undefined): Side | null {
  const code = /\{\{\s*(?:#invoke:flag\s*\|\s*)?(?:fbaicon|flagicon|fbicon)\s*\|\s*([A-Z]{3})\b/i.exec(raw ?? "")?.[1].toUpperCase(), name = plain(raw), page = /\[\[([^\]|#]+)/.exec(raw ?? "")?.[1].trim() ?? null;
  return code && name ? { name, page, code } : null;
}

/** Reads every match box with a final score. Matches still to come, called off or awarded have no plain score and are left out. */
export function parseMatchBoxes(text: string, only?: string): WikiMatch[] {
  const heads = [...text.matchAll(/^={2,}\s*(.+?)\s*={2,}\s*$/gm)].map((h) => ({ at: h.index, round: ROUNDS.find(([r]) => r.test(plain(h[1])))?.[1] })).filter((h) => h.round);
  return templates(text, /football ?box( collapsible)?$/i).flatMap((t): WikiMatch[] => {
    const f = fields(t.body), d = /\{\{\s*start date\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(f.date ?? ""), score = /^(\d{1,2})\s*[–−-]\s*(\d{1,2})(?:\s*\(?(a\.?e\.?t\.?)\)?)?$/i.exec(plain(f.score));
    const home = side(f.team1), away = side(f.team2), round = only ?? heads.filter((h) => h.at < t.at).at(-1)?.round;
    if (!d || !score || !home || !away || !round) return [];
    const pens = /(\d{1,2})\s*[–−-]\s*(\d{1,2})/.exec(plain(f.penaltyscore)), extra = !!score[3] || /^(y|yes|1|true)/i.test(plain(f.aet));
    return [{
      round, date: `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}`, time: /\b(\d{1,2}:\d{2})\b/.exec(plain(f.time))?.[1] ?? null,
      home: home.name, homePage: home.page, homeCode: home.code, away: away.name, awayPage: away.page, awayCode: away.code,
      hg: +score[1], ag: +score[2], hthg: null, htag: null, ending: pens ? `pens ${pens[1]}-${pens[2]}` : extra ? "aet" : null,
    }];
  });
}

/** Of a club's short name and its page title, the one we already know. */
function known(db: Db, name: string, page: string | null, code: string): string {
  const has = db.prepare("SELECT 1 FROM team_aliases WHERE country = ? AND alias = ?");
  return [name, page].find((n) => n && has.get(countryOf(code, n) ?? "", fold(n))) ?? name;
}

/** This season is read every time. Last season is read until its final is stored. */
export async function syncWikipediaCups(store: Store, run: Run): Promise<void> {
  addCups(store.db);
  const now = seasonStartYear(new Date().toISOString().slice(0, 10)), added: string[] = [];
  for (const c of EUROPE) for (const y of [now - 1, now]) {
    const season = seasonName(y);
    if (y < now && store.db.prepare("SELECT 1 FROM fixtures WHERE competition_id = ? AND season = ? AND round = 'Final'").get(c.id, season)) continue;
    const base = `${y}–${String((y + 1) % 100).padStart(2, "0")} UEFA ${c.name}`;
    // One page at a time: they are long, and an answer that grows too big leaves some out.
    const read = async (title: string) => content((await ask(store.db, { titles: title, prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1" })).query?.pages?.[0]);
    const found = [...parseMatchBoxes(await read(`${base} league phase`)), ...parseMatchBoxes(await read(`${base} knockout phase`)).filter((m) => m.round !== "Final"), ...parseMatchBoxes(await read(`${y + 1} UEFA ${c.name} final`), "Final").slice(0, 1)];
    const list = found.map((m) => ({ ...m, home: known(store.db, m.home, m.homePage, m.homeCode), away: known(store.db, m.away, m.awayPage, m.awayCode) }));
    saveCup(store, run, c.id, season, list, added);
    run.log("info", `${c.name} ${season}: ${list.length} finished matches`);
  }
  if (added.length) run.log("info", `${added.length} clubs added: ${added.join(", ")}`);
}
