// Puts two or more players side by side on the job they do, and says what each choice gives up.
import { findEntry, getPools, poolOf, type Entry } from "./data.ts";
import { trustWord } from "./engine.ts";
import { MODELS, PROFILE, show, STAT, UNRECORDED, type Model } from "./metrics.ts";

export interface Side { key: string; name: string; model: Model; job: string; where: string; score: number | null; rank: number | null; of: number; percentile: number | null; trust: string; coverage: number; completeness: number; minutes: number; parts: { name: string; weight: number; score: number | null }[]; strengths: string[]; weaknesses: string[] }
export interface ScoreComparison { sides: Side[]; missing: string[]; shared: boolean; model: Model | null; parts: { name: string; weight: number; scores: (number | null)[] }[]; figures: { id: string; name: string; help: string; text: (string | null)[]; pct: (number | null)[] }[]; words: string[]; cautions: string[]; absent: string[] }

export function compareScores(keys: string[]): ScoreComparison {
  const wanted = [...new Set(keys)].slice(0, 4), options = wanted.map((k) => MODELS.flatMap((m) => { const e = findEntry(k, m.id); return e && e.model === m.id ? [e] : []; }));
  // If every one of them played some position, compare them there; otherwise each on his main one.
  const common = MODELS.filter((m) => options.every((o) => o.some((e) => e.model === m.id))).sort((a, b) => least(options, b.id) - least(options, a.id))[0]?.id;
  const chosen = options.flatMap((o) => { const e = o.find((x) => x.model === common) ?? o.find((x) => x.primary) ?? o[0]; return e ? [e] : []; }), missing = wanted.filter((_, i) => !options[i].length);
  const shared = chosen.length > 1 && chosen.every((e) => e.model === chosen[0].model), model = shared ? chosen[0].model : null;
  const parts = model ? chosen[0].scored.parts.map((p, i) => ({ name: p.name, weight: p.weight, scores: chosen.map((e) => e.scored.parts[i].score) })) : [];
  const ids = model ? PROFILE[model] : [...STAT.keys()], figures = ids.filter((id) => chosen.length > 0 && (model ? chosen.some((e) => e.scored.marks[id]) : chosen.every((e) => e.scored.marks[id]))).map((id) => { const s = STAT.get(id)!; return { id, name: s.name, help: s.help, text: chosen.map((e) => (e.scored.marks[id] ? show(s, e.scored.marks[id].value) : null)), pct: chosen.map((e) => e.scored.marks[id]?.pct ?? null) }; });
  const pools = new Set(chosen.map((e) => poolOf(e.comp, e.season)));
  return {
    sides: chosen.map(side), missing, shared, model, parts, figures, words: model ? words(chosen, parts) : chosen.length > 1 ? ["They play different positions, so their scores measure different jobs and can't be set against each other. Each bar compares a player with others who do his own job."] : [],
    absent: model ? UNRECORDED[model] : [],
    cautions: [
      pools.size > 1 && "Each score ranks a player against the others in his own competition. A higher score in a weaker one doesn't make him the better player.",
      chosen.some((e) => trustWord(e.scored.trust) === "Low") && `Few minutes stand behind ${chosen.filter((e) => trustWord(e.scored.trust) === "Low").map((e) => e.name).join(" and ")}, so treat small gaps as level.`,
      chosen.length > 1 && "Teams play differently. A defender in a side that attacks a lot gets less to do, and a midfielder told to hold his position creates less.",
    ].filter(Boolean) as string[],
  };
}
const least = (o: Entry[][], m: Model) => Math.min(...o.map((l) => l.find((e) => e.model === m)?.minutes ?? 0));
function side(e: Entry): Side {
  const s = e.scored, ranked = s.parts.flatMap((p) => p.stats.filter((x) => x.pct != null).map((x) => ({ id: x.id, pct: x.pct! }))), all = ranked.length ? ranked : Object.entries(s.marks).map(([id, k]) => ({ id, pct: k.pct })), names = (l: { id: string }[]) => l.map((x) => STAT.get(x.id)!.name);
  return { key: e.key, name: e.name, model: e.model, job: MODELS.find((m) => m.id === e.model)!.name, where: getPools().find((p) => p.id === poolOf(e.comp, e.season))!.label, score: s.score, rank: s.rank, of: s.of, percentile: s.percentile, trust: trustWord(s.trust), coverage: s.coverage, completeness: s.completeness, minutes: e.minutes, parts: s.parts.map((p) => ({ name: p.name, weight: p.weight, score: p.score })), strengths: names(all.filter((x) => x.pct >= 75).sort((a, b) => b.pct - a.pct).slice(0, 4)), weaknesses: names(all.filter((x) => x.pct <= 30).sort((a, b) => a.pct - b.pct).slice(0, 3)) };
}

const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
/** A gap smaller than this many percentile points is treated as level. */
export const LEVEL = 10;
export function words(players: { name: string; scored: Entry["scored"] }[], parts: { name: string; weight: number; scores: (number | null)[] }[]): string[] {
  const out: string[] = [], scored = players.filter((p) => p.scored.score != null);
  if (scored.length === players.length) {
    const order = [...players].sort((a, b) => b.scored.score! - a.scored.score!), gap = order[0].scored.score! - order[1].scored.score!;
    out.push(gap < 5 ? `Overall there's little between ${list(order.filter((p) => order[0].scored.score! - p.scored.score! < 5).map((p) => p.name))}. Which one suits you depends on what you need most.` : `${order[0].name} has the higher score with these weights, by ${gap.toFixed(0)} points. That isn't the whole story.`);
  } else out.push("There's no overall score for everyone here, because too little is recorded. The figures both have are still worth a look.");
  players.forEach((p, i) => {
    const ahead = parts.filter((x) => x.scores[i] != null && x.scores.every((v, j) => j === i || (v != null && x.scores[i]! - v >= LEVEL))).sort((a, b) => gapOf(b, i) * b.weight - gapOf(a, i) * a.weight).slice(0, 3);
    out.push(ahead.length ? `Choose ${p.name} for ${list(ahead.map((x) => x.name.toLowerCase()))}.` : `${p.name} isn't clearly ahead on any one part of the job.`);
  });
  const level = parts.filter((x) => x.scores.every((v) => v != null) && Math.max(...(x.scores as number[])) - Math.min(...(x.scores as number[])) < LEVEL).map((x) => x.name.toLowerCase());
  if (level.length) out.push(`About level on ${list(level)}.`);
  return out;
}
const gapOf = (x: { scores: (number | null)[] }, i: number) => x.scores[i]! - Math.max(...x.scores.filter((v, j) => j !== i && v != null).map(Number));
