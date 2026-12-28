"use client";

import { ArrowLeftRight, Hash, LayoutGrid, Repeat, RotateCcw, X } from "lucide-react";
import Link from "@/components/layout/Link";
import { useState } from "react";
import type { Member } from "@/lib/platform/duel";
import { pairByRole, pairByShirt, ROLE_NAMES, STARTERS, swapInto, type Role } from "@/lib/platform/squadRoles";
import { PlayerPhoto } from "@/components/layout/Crest";
import { num } from "@/lib/format";

type Pair = [Member | null, Member | null];
const FACTS: { label: string; value: (p: Member) => number | null; plain?: boolean; none?: string }[] = [
  { label: "League games this season", value: (p) => p.season?.games ?? null },
  { label: "League goals this season", value: (p) => (p.roles[0] === "GK" ? null : p.season?.goals ?? null) },
  { label: "European games this season", value: (p) => p.europe?.games ?? null },
  { label: "European goals this season", value: (p) => (p.roles[0] === "GK" ? null : p.europe?.goals ?? null) },
  { label: "Saves this season", value: (p) => (p.roles[0] === "GK" ? p.season?.saves ?? null : null) },
  { label: "Minutes this season", value: (p) => p.season?.minutes ?? null },
  { label: "League games for the club", value: (p) => p.apps },
  { label: "League goals for the club", value: (p) => (p.roles[0] === "GK" ? null : p.goals) },
  { label: "International caps", value: (p) => p.caps, none: "None listed" },
  { label: "Age", value: (p) => p.age, plain: true },
];

function Side({ p, right }: { p: Member | null; right?: boolean }) {
  if (!p) return <span className={`text-sm text-foreground-muted ${right ? "" : "text-right"}`}>No one listed</span>;
  const name = <span className="font-semibold leading-tight">{p.name}</span>;
  return (
    <span className={`flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:gap-3 ${right ? "sm:text-left" : "sm:flex-row-reverse sm:text-right"}`}>
      {p.credit ? <a href={p.credit} target="_blank" rel="noreferrer" title={`Photo of ${p.name} on Wikimedia Commons`} className="rounded-full"><PlayerPhoto src={p.photo} name={p.name} size={60} /><span className="sr-only">Photo credit for {p.name}</span></a> : <PlayerPhoto src={p.photo} name={p.name} size={60} />}
      <span className="min-w-0"><span className="block break-words">{p.page ? <a className="hover:underline" href={`https://en.wikipedia.org/wiki/${encodeURIComponent(p.page.replace(/ /g, "_"))}`} target="_blank" rel="noreferrer">{name}</a> : name}</span><span className="block text-xs text-foreground-muted">{p.shirt != null ? `Number ${p.shirt}` : "No number"}{p.roles[0] ? `, ${ROLE_NAMES[p.roles[0]].toLowerCase()}` : ""}</span></span>
    </span>
  );
}

const used = (p: Member) => [p.season?.minutes != null ? `${num(p.season.minutes)} minutes` : p.season?.games != null ? `${p.season.games} league games` : "Games not recorded", p.roles[0] !== "GK" && p.season?.goals != null ? `${p.season.goals} ${p.season.goals === 1 ? "goal" : "goals"}` : null].filter(Boolean).join(", ");

/** Everyone else at the club who plays this position. */
function Subs({ club, role, options, onPick, onClose }: { club: string; role: string; options: { i: number; p: Member; at: string | null }[]; onPick: (i: number) => void; onClose: () => void }) {
  return (
    <div className="mt-4 rounded-xl border border-panel-border bg-background-elevated p-3">
      <div className="flex items-center justify-between gap-3"><h5 className="text-sm font-semibold">{club}: who plays {role}?</h5><button type="button" className="btn !px-3" onClick={onClose} aria-label="Close"><X size={16} aria-hidden="true" /></button></div>
      {options.length === 0 ? <p className="mt-2 text-sm text-foreground-muted">No one else in this squad is listed for the position.</p> : (
        <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto">{options.map(({ i, p, at }) => <li key={i}><button type="button" onClick={() => onPick(i)} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-panel-hover"><PlayerPhoto src={p.photo} name={p.name} size={38} /><span className="min-w-0"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-foreground-muted">{used(p)}{at && `. Changes places with your ${at}`}</span></span></button></li>)}</ul>
      )}
    </div>
  );
}

interface Swap { clubs: [string, string]; role: string; options: (side: 0 | 1) => { i: number; p: Member; at: string | null }[]; pick: (side: 0 | 1, i: number) => void }
function PairCard({ title, pair, swap }: { title: string; pair: Pair; swap?: Swap }) {
  const [open, setOpen] = useState<0 | 1 | null>(null);
  const [a, b] = pair, rows = FACTS.map((f) => ({ ...f, v: [a && f.value(a), b && f.value(b)] })).filter((f) => (a && b && !f.none ? f.v.every((v) => v != null) : f.v.some((v) => v != null))), keys = [a?.season?.key, b?.season?.key];
  return (
    <li className="panel p-4 sm:p-5">
      <h4 className="text-center font-display text-lg text-flood">{title}</h4>
      <div className="mt-3 grid grid-cols-2 items-center gap-4 sm:gap-8"><Side p={a} /><Side p={b} right /></div>
      {swap && <div className="mt-3 grid grid-cols-2 gap-4 sm:gap-8">{([0, 1] as const).map((s) => <button key={s} type="button" className={`btn ${s ? "sm:justify-self-start" : "sm:justify-self-end"}`} aria-expanded={open === s} onClick={() => setOpen(open === s ? null : s)}><Repeat size={15} aria-hidden="true" />Swap<span className="sr-only"> the {swap.clubs[s]} {swap.role}</span></button>)}</div>}
      {swap && open != null && <Subs club={swap.clubs[open]} role={swap.role} options={swap.options(open)} onPick={(i) => { swap.pick(open, i); setOpen(null); }} onClose={() => setOpen(null)} />}
      {rows.length > 0 && (
        <dl className="mt-4 text-sm">{rows.map(({ label, v, plain, none }) => { const lead = plain || v[0] == null || v[1] == null || v[0] === v[1] ? -1 : v[0] > v[1] ? 0 : 1; const cell = (i: 0 | 1) => <span className={`font-mono ${lead === i ? "font-bold" : "text-foreground-muted"}`}>{v[i] == null ? <span className="font-sans text-xs">{(i ? b : a) ? none ?? "Not recorded" : ""}</span> : num(v[i]!)}{lead === i && <span className="sr-only"> (higher)</span>}</span>; return (
          <div key={label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-panel-border py-1.5">
            <dd className="flex items-center justify-end gap-2">{lead === 0 && <span className="h-2 w-2 rounded-full bg-home" aria-hidden="true" />}{cell(0)}</dd><dt className="w-36 text-center text-xs text-foreground-muted sm:w-48">{label}</dt><dd className="flex items-center gap-2">{cell(1)}{lead === 1 && <span className="h-2 w-2 rounded-full bg-away" aria-hidden="true" />}</dd>
          </div>
        ); })}</dl>
      )}
      {keys[0] && keys[1] && <Link href={`/players/compare?ids=${encodeURIComponent(keys.join(","))}`} className="link mt-3 flex items-center justify-center gap-1.5 text-sm"><ArrowLeftRight size={15} aria-hidden="true" />Full player comparison</Link>}
    </li>
  );
}

export function OppositeNumbers({ home, away, names, order }: { home: Member[]; away: Member[]; names: [string, string]; order: string }) {
  const [by, setBy] = useState<"role" | "shirt">("role"), [more, setMore] = useState(false);
  const squads = [home, away] as const;
  const slots = pairByRole(home, away).flatMap(({ role, pairs }) => pairs.map((pair, i) => ({ key: `${role}${i}`, role, pair, first: i < (STARTERS[role] ?? 1) })));
  const start = (s: 0 | 1) => Object.fromEntries(slots.map((x) => [x.key, x.pair[s] ? squads[s].indexOf(x.pair[s]!) : null])) as Record<string, number | null>;
  const [picks, setPicks] = useState<[Record<string, number | null>, Record<string, number | null>] | null>(null), places = picks ?? [start(0), start(1)];
  const roleOf = (key: string) => slots.find((x) => x.key === key)!.role;
  const swapFor = (key: string, role: Role): Swap => ({
    clubs: names, role: ROLE_NAMES[role].toLowerCase(),
    options: (s) => squads[s].flatMap((p, i) => { if (places[s][key] === i || !p.roles.includes(role)) return []; const at = Object.keys(places[s]).find((k) => places[s][k] === i); return [{ i, p, at: at && roleOf(at) !== role && slots.find((x) => x.key === at)!.first ? ROLE_NAMES[roleOf(at)].toLowerCase() : null }]; }),
    pick: (s, i) => setPicks(s === 0 ? [swapInto(places[0], key, i), places[1]] : [places[0], swapInto(places[1], key, i)]),
  });
  const at = (s: 0 | 1, key: string) => { const i = places[s][key]; return i == null ? null : squads[s][i]; };
  const roles = slots.map((x) => ({ key: x.key, title: ROLE_NAMES[x.role], pair: [at(0, x.key), at(1, x.key)] as Pair, first: x.first, swap: swapFor(x.key, x.role) as Swap | undefined })).filter((x) => x.pair[0] || x.pair[1]);
  const shirts = pairByShirt(home, away).map(({ shirt, pair }) => ({ key: `n${shirt}`, title: `Number ${shirt}`, pair: pair as Pair, first: !!pair[0] && !!pair[1] && shirt <= 11, swap: undefined as Swap | undefined }));
  const list = by === "role" ? roles : shirts, shown = more ? list : list.filter((x) => x.first), rest = list.length - list.filter((x) => x.first).length;
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Match players up by">
        <button type="button" className="btn" aria-pressed={by === "role"} onClick={() => setBy("role")}><LayoutGrid size={16} aria-hidden="true" />By position</button>
        <button type="button" className="btn" aria-pressed={by === "shirt"} onClick={() => setBy("shirt")}><Hash size={16} aria-hidden="true" />By shirt number</button>
        {picks && by === "role" && <button type="button" className="btn" onClick={() => setPicks(null)}><RotateCcw size={16} aria-hidden="true" />Undo swaps</button>}
      </div>
      <p className="mt-3 max-w-prose text-sm text-foreground-muted">{by === "role" ? order : "The same number in both squads, whatever position they play. Numbers 1 to 11 come first."}</p>
      <div className="sticky top-14 z-10 mt-3 grid grid-cols-2 gap-4 bg-background/95 py-2 text-center font-display text-lg lg:top-0"><span className="flex items-center justify-center gap-2"><span className="h-3 w-3 shrink-0 rounded-full bg-home" aria-hidden="true" />{names[0]}</span><span className="flex items-center justify-center gap-2"><span className="h-3 w-3 shrink-0 rounded-full bg-away" aria-hidden="true" />{names[1]}</span></div>
      <ul className="mt-2 grid gap-3 xl:grid-cols-2">{shown.map((x) => <PairCard key={x.key} title={x.title} pair={x.pair} swap={x.swap} />)}</ul>
      {rest > 0 && <button type="button" className="btn mt-4 w-full" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show the rest of both squads (${rest} more)`}</button>}
    </div>
  );
}
