import { BookOpen, BrainCircuit, ChartNoAxesColumn, Coins, Goal, Grid3x3, History, House, Layers, Lightbulb, ListOrdered, MapPin, Plane, Scale, Stethoscope, Swords, Timer, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "@/components/layout/Link";
import { versusHref } from "@/lib/paths";
import { notFound } from "next/navigation";
import { getMatch, getReport, type Absence, type MatchView, getUpcoming } from "@/lib/platform/queries";
import type { FeatureGroup } from "@/lib/platform/model/features";
import { Crest, Flag, PlayerPhoto } from "@/components/layout/Crest";
import { SignalTag } from "@/components/match/CouponRow";
import { FormCompare } from "@/components/match/FormCompare";
import { PastMatchView } from "@/components/match/PastMatchView";
import { getPastMatch } from "@/lib/platform/duel";
import { ModelTable } from "@/components/match/ModelTable";
import { OddsPanel } from "@/components/match/OddsPanel";
import { ScoreLab } from "@/components/match/ScoreLab";
import { confidenceWord, fullDate, longDay, num, pct, stamp, time } from "@/lib/format";

export const dynamic = "force-static";
/** Matches to come are ready-made. A past one is kept once someone has opened it. */
export const generateStaticParams = () => (getUpcoming() ?? []).map((m) => ({ id: String(m.id) }));
type Props = { params: Promise<{ id: string }> };

const idOf = async (params: Props["params"]) => Number((await params).id) || 0;
const load = async (params: Props["params"]) => { const id = Number((await params).id); return Number.isInteger(id) ? getMatch(id) : null; };

export async function generateMetadata({ params }: Props) {
  const v = await load(params), p = v ? null : getPastMatch(await idOf(params));
  return { title: v ? `${v.card.home.name} v ${v.card.away.name} | Formbook` : p ? `${p.home.name} ${p.hg}–${p.ag} ${p.away.name} | Formbook` : "Match not found | Formbook" };
}

const ICONS: Record<string, LucideIcon> = { Scorelines: Grid3x3, Goals: Goal, "How it could unfold": Timer, "Why the model says this": Lightbulb, "What each model thinks": BrainCircuit, "Form and statistics": ChartNoAxesColumn, "Against the bookmakers": Coins, "Injuries and suspensions": Stethoscope, "Past meetings": History, "League table": ListOrdered, "Prediction log": BookOpen };

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const Icon = ICONS[title] ?? Layers;
  return <section className="panel p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Icon size={19} aria-hidden="true" /></span>{title}</h2>{note && <p className="mt-1 max-w-prose text-sm text-foreground-muted">{note}</p>}<div className="mt-4">{children}</div></section>;
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;

function factorText(group: FeatureGroup, v: MatchView): [string, string] {
  const f = v.detail.features, n = (k: string, d = 1) => (f[k] == null ? "unknown" : f[k]!.toFixed(d));
  switch (group) {
    case "strength": return ["Overall strength and home advantage", `Elo rating ${num(v.detail.elo[0])} against ${num(v.detail.elo[1])}, with home advantage counted here.`];
    case "form": return ["Recent results", `${n("ptsH15")} points a match against ${n("ptsA15")} over the last 15.`];
    case "shots": return ["Shots created and allowed", f.shareH == null || f.shareA == null ? "Shot counts aren't available for both sides." : `Took ${pct(f.shareH)} of the shots in recent matches, against ${pct(f.shareA)} for the visitors.`];
    case "finishing": return ["Finishing and goalkeeping", "Goals scored and conceded beyond what the shots would suggest. Usually fades."];
    case "h2h": return ["Past meetings", "Counts for little: squads change faster than fixtures repeat."];
    case "goals": return ["Goals scored and conceded", "Averages over the last ten matches."];
    case "venue": return ["Home and away record", "Recent goal difference at home and on the road."];
    case "corners": return ["Corners", "A rough guide to territory."];
    case "schedule": return ["Rest and congestion", `${n("restH", 0)} days' rest against ${n("restA", 0)}.`];
    default: return ["Competition", "League level and stage of the season."];
  }
}

function AbsenceList({ name, list }: { name: string; list: Absence[] }) {
  return (
    <div>
      <h3 className="font-semibold">{name}</h3>
      {list.length === 0 && <p className="mt-2 text-sm text-foreground-muted">Nobody flagged.</p>}
      <ul className="mt-2 space-y-2.5">{list.map((a) => <li key={a.name} className="flex items-center gap-3 text-sm"><PlayerPhoto src={a.photo} name={a.name} size={40} /><span className="min-w-0"><span className="font-semibold">{a.name}</span> <span className="text-foreground-muted">{a.position}</span><span className="block text-xs text-foreground-muted">{a.reason || ({ i: "Injured", s: "Suspended", d: "Doubtful" } as Record<string, string>)[a.status]}{a.minutes != null && `. ${num(a.minutes)} minutes, ${a.goals ?? 0} goals this season`}</span></span></li>)}</ul>
    </div>
  );
}

export default async function MatchPage({ params }: Props) {
  const v = await load(params);
  if (!v) { const past = getPastMatch(await idOf(params)); if (!past) notFound(); return <PastMatchView m={past} />; }
  const { card: m, detail: d } = v, report = getReport(), mk = d.markets, H = m.home.name, A = m.away.name;
  const place = (id: number) => v.table.findIndex((r) => r.teamId === id) + 1;
  const best = m.p.indexOf(Math.max(...m.p)), word = confidenceWord(m.confidence), fav = best === 1 ? "A draw" : best === 0 ? H : A;
  const iv = [d.intervals.home, d.intervals.draw, d.intervals.away];
  const actual = v.result ? (v.result[0] > v.result[1] ? 0 : v.result[0] === v.result[1] ? 1 : 2) : null;
  const outcome = [[`${H} win`, House, "var(--home-color)"], ["Draw", Scale, "var(--draw-color)"], [`${A} win`, Plane, "var(--away-color)"]] as const;
  const compRecord = report?.competitions.find((c) => c.id === m.comp);
  const missing = [
    d.data.shotCover < 0.5 && "Shot counts are missing for many of these teams' recent matches, so their ratings lean on goals alone.",
    d.data.depth < 15 && `One side has only ${d.data.depth} matches on record.`,
    !v.odds && "No bookmaker prices yet, so there is nothing to check the model against.",
    v.absences ? "Injuries and suspensions are listed below but don't change the numbers. Past injury records aren't available, so their effect couldn't be tested." : "Injuries, suspensions and lineups aren't available for this league from a connected source.",
    "Weather, travel, managers and motivation aren't modelled.",
  ].filter(Boolean) as string[];
  const swing = Math.max(...d.factors.map((f) => Math.abs(f.swing)), 0.01);
  const h2h = v.meetings.reduce((t, g) => { const us = g.homeId === m.home.id ? g.hg - g.ag : g.ag - g.hg; t[us > 0 ? 0 : us === 0 ? 1 : 2]++; return t; }, [0, 0, 0]);
  const goalRows: [string, number][] = [...(["0.5", "1.5", "2.5", "3.5", "4.5"] as const).map((k): [string, number] => [`Over ${k} goals`, mk.over[k]]), ["Both teams score", mk.btts], [`${H} clean sheet`, mk.cleanSheet.home], [`${A} clean sheet`, mk.cleanSheet.away]];
  const near = (() => { const i = v.table.map((r, k) => [r, k] as const).filter(([r]) => r.teamId === m.home.id || r.teamId === m.away.id).map(([, k]) => k); return v.table.map((r, k) => ({ r, k })).filter(({ k }) => k < 3 || i.some((q) => Math.abs(q - k) <= 1)); })();

  return (
    <main>
      <section className="relative isolate overflow-hidden border-b border-panel-border">
        <Image src="/photos/stand.webp" alt="" fill priority sizes="100vw" className="-z-10 object-cover object-[50%_35%] opacity-25 mix-blend-luminosity" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#23287a]/70 to-background" aria-hidden="true" />
        <div className="mx-auto max-w-5xl px-4 pb-8 pt-6 sm:px-6">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground-muted"><Link href={`/fixtures?comp=${m.comp}`} className="flex items-center gap-2 hover:underline"><Flag country={m.country} />{m.compName}</Link><span>{longDay(m.kickoff ?? m.date)}, {time(m.kickoff)}</span>{v.venue && <span className="flex items-center gap-1"><MapPin size={14} aria-hidden="true" />{v.venue}</span>}</p>
          <h1 className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
            {[m.home, m.away].map((t, i) => (
              <span key={t.id} className={`flex min-w-0 flex-col items-center gap-2 text-center sm:gap-4 ${i ? "order-3 sm:flex-row" : "order-1 sm:flex-row-reverse sm:text-right"} ${i ? "sm:text-left" : ""}`}>
                <Crest name={t.name} src={t.crest} size={84} />
                <span className="min-w-0"><span className="block font-display text-lg font-bold leading-tight sm:text-3xl">{t.name}</span>{place(t.id) > 0 && <span className="block text-xs font-normal text-foreground-muted sm:text-sm">{ordinal(place(t.id))} in the table</span>}</span>
              </span>
            ))}
            <span className="order-2 text-center"><span className="block whitespace-nowrap font-display text-4xl font-extrabold text-flood sm:text-5xl">{v.result ? `${v.result[0]}–${v.result[1]}` : `${m.score[0]}–${m.score[1]}`}</span><span className="block text-xs font-normal text-foreground-muted">{v.result ? "Full time" : `likeliest score, ${pct(m.scoreP)}`}</span></span>
          </h1>
          <div className="mt-7 grid grid-cols-3 gap-2">
            {outcome.map(([label, Icon, tone], i) => (
              <div key={label} className="coupon-cell p-3 sm:p-4" data-top={best === i} style={{ "--fill": pct(m.p[i]), "--tone": tone } as React.CSSProperties}>
                <div className="flex items-start justify-between gap-1"><span className="text-xs font-semibold leading-tight sm:text-sm">{label}</span><Icon size={18} className="shrink-0 opacity-80" aria-hidden="true" /></div>
                <div className="mt-1 font-display text-3xl font-extrabold sm:text-4xl">{pct(m.p[i])}</div>
                <div className="text-xs opacity-85">Likely range {Math.round(iv[i].low * 100)} to {pct(iv[i].high)}</div>
                {actual === i && <div className="mt-1 text-xs font-bold">This happened</div>}
              </div>
            ))}
          </div>
          <p className="mt-4 max-w-prose text-sm text-foreground/90">{fav} is the likeliest result, but it fails to happen about {Math.round((1 - m.p[best]) * 10)} times in 10. {word} data confidence ({m.confidence} out of 100) reflects how much the models had to work with, not how sure the result is.</p>
          <Link href={versusHref(m.home.id, m.away.id)} className="btn mt-4 border-flood bg-flood text-ink"><Swords size={17} aria-hidden="true" />Player by player, and every meeting</Link>
          {m.signals.length > 0 && <ul className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">{m.signals.map((s) => <li key={s}><SignalTag signal={s} /></li>)}</ul>}
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <Section title="Scorelines"><ScoreLab lh={m.xg[0]} la={m.xg[1]} p={m.p} rho={report?.rho ?? -0.06} homeName={H} awayName={A} /></Section>

        <div className="grid gap-5 lg:grid-cols-2">
          <Section title="Goals" note={`About ${(m.xg[0] + m.xg[1]).toFixed(1)} goals expected: ${m.xg[0].toFixed(2)} for ${H}, ${m.xg[1].toFixed(2)} for ${A}.`}>
            <ul className="space-y-2.5">{goalRows.map(([l, p]) => <li key={l} className="grid grid-cols-[9.5rem_1fr_2.75rem] items-center gap-3 text-sm"><span className="truncate" title={l}>{l}</span><span className="h-2.5 overflow-hidden rounded-sm bg-background-elevated"><span className="block h-full rounded-r-sm bg-accent" style={{ width: `${p * 100}%` }} /></span><span className="text-right font-mono font-semibold">{pct(p)}</span></li>)}</ul>
          </Section>
          <Section title="How it could unfold" note={`${d.tempo === "Average" ? "A typical" : d.tempo === "Fast" ? "A higher-scoring than usual" : "A lower-scoring than usual"} match by expected goals. ${d.dominance > 0.6 ? `${H} should do most of the attacking.` : d.dominance < 0.4 ? `${A} should do most of the attacking.` : "Neither side should dominate the attack."}`}>
            <table className="w-full text-sm">
              <thead className="text-xs text-foreground-muted"><tr><th /><th className="pb-2 text-right font-semibold">{H}</th><th className="pb-2 text-right font-semibold">{A}</th></tr></thead>
              <tbody>
                {([["Score at least one", ...[mk.atLeast.home[0], mk.atLeast.away[0]].map(pct)], ["Score two or more", ...[mk.atLeast.home[1], mk.atLeast.away[1]].map(pct)], ["Score three or more", ...[mk.atLeast.home[2], mk.atLeast.away[2]].map(pct)], ["Goals expected, first half", ...d.half.first.map((x) => x.toFixed(2))], ["Goals expected, second half", ...d.half.second.map((x) => x.toFixed(2))], ["Ahead at half time", pct(d.half.result[0]), pct(d.half.result[2])]] as string[][]).map((r) => <tr key={r[0]} className="border-t border-panel-border"><td className="py-2">{r[0]}</td><td className="text-right font-mono font-semibold">{r[1]}</td><td className="text-right font-mono font-semibold">{r[2]}</td></tr>)}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-foreground-muted">Level at half time: {pct(d.half.result[1])}. Half-time figures use this league&apos;s usual split of {pct(d.half.share)} of goals before the break.</p>
          </Section>
        </div>

        <Section title="Why the model says this" note="Each bar shows how far the prediction would move if that information were ordinary. Left helps the home side, right helps the visitors.">
          <ul className="space-y-3">
            {d.factors.filter((f) => Math.abs(f.swing) >= 0.002).map((f) => { const [t, why] = factorText(f.group, v), w = (Math.abs(f.swing) / swing) * 50; return (
              <li key={f.group} className="grid gap-x-5 gap-y-1 sm:grid-cols-[1fr_1.1fr] sm:items-center">
                <div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-foreground-muted">{why}</p></div>
                <div className="flex items-center gap-3"><span className="relative h-4 flex-1 rounded-sm bg-background-elevated"><span className="absolute inset-y-0 left-1/2 w-px bg-foreground-muted" /><span className="absolute inset-y-0 rounded-sm" style={f.swing > 0 ? { right: "50%", width: `${w}%`, background: "var(--home-color)" } : { left: "50%", width: `${w}%`, background: "var(--away-color)" }} /></span><span className="w-32 text-right text-xs"><b className="font-mono">{(Math.abs(f.swing) * 100).toFixed(1)} pts</b> to {f.swing > 0 ? "home" : "away"}</span></div>
              </li>
            ); })}
          </ul>
          <h3 className="mt-6 font-semibold">What it doesn&apos;t know</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground-muted">{missing.map((x) => <li key={x}>{x}</li>)}</ul>
          {compRecord && <p className="mt-4 text-sm">In {m.compName} it has called {pct(compRecord.accuracy)} of results correctly over {num(compRecord.n)} test matches.</p>}
        </Section>

        <Section title="What each model thinks"><ModelTable detail={d} card={m} /></Section>
        <Section title="Form and statistics" note="Switch the window to see whether a run of form is real or just the last few weeks."><FormCompare home={v.recent.home} away={v.recent.away} homeName={H} awayName={A} /></Section>
        <Section title="Against the bookmakers"><OddsPanel view={v} report={report} /></Section>

        {v.absences && <Section title="Injuries and suspensions" note="From the Fantasy Premier League feed. Shown for context; the numbers above don't include them."><div className="grid gap-6 sm:grid-cols-2"><AbsenceList name={H} list={v.absences.home} /><AbsenceList name={A} list={v.absences.away} /></div></Section>}

        <div className="grid gap-5 lg:grid-cols-2">
          <Section title="Past meetings">
            {v.meetings.length === 0 ? <p className="text-sm text-foreground-muted">No meetings on record.</p> : (<>
              <p className="text-sm">Last {v.meetings.length}: {H} won {h2h[0]}, {h2h[1]} drawn, {A} won {h2h[2]}.</p>
              <ul className="mt-3 text-sm">{v.meetings.map((g) => <li key={g.date + g.home} className="grid grid-cols-[5.5rem_1fr_auto_1fr] items-center gap-2 border-t border-panel-border py-2"><span className="text-xs text-foreground-muted">{fullDate(g.date)}</span><span className="truncate text-right">{g.home}</span><span className="font-mono font-bold">{g.hg}–{g.ag}</span><span className="truncate">{g.away}</span></li>)}</ul></>)}
          </Section>
          <Section title="League table">
            {near.length === 0 ? <p className="text-sm text-foreground-muted">No matches played this season yet.</p> : (
              <table className="w-full text-sm"><thead className="text-xs text-foreground-muted"><tr><th className="pb-2 text-left font-semibold">Pos</th><th className="pb-2 text-left font-semibold">Team</th><th className="pb-2 text-right font-semibold">P</th><th className="pb-2 text-right font-semibold">GD</th><th className="pb-2 text-right font-semibold">Pts</th></tr></thead>
                <tbody>{near.map(({ r, k }) => { const us = r.teamId === m.home.id || r.teamId === m.away.id; return <tr key={r.teamId} className={`border-t border-panel-border ${us ? "bg-accent-dim font-bold" : ""}`}><td className="py-2 pl-1 font-mono">{k + 1}</td><td><span className="flex items-center gap-2"><Crest name={r.name} src={r.crest} size={18} />{r.name}</span></td><td className="text-right font-mono">{r.played}</td><td className="text-right font-mono">{r.gf - r.ga}</td><td className="pr-1 text-right font-mono">{r.points}</td></tr>; })}</tbody></table>)}
            <p className="mt-2 text-xs text-foreground-muted">Built from results before this match, so points deductions aren&apos;t included.</p>
          </Section>
        </div>

        <Section title="Prediction log" note="Predictions are added, never changed, so you can see how the view moved.">
          <ul className="text-sm">{v.versions.slice(0, 8).map((x, i) => <li key={x.at} className="flex flex-wrap justify-between gap-x-4 border-t border-panel-border py-2"><span>{stamp(x.at)}{i === 0 && <b> (latest)</b>}</span><span className="font-mono">{x.p.map(pct).join(" / ")}</span><span className="text-xs text-foreground-muted">Model {x.model}</span></li>)}</ul>
          <p className="mt-3 text-xs text-foreground-muted">Sources used: {v.sources.join(", ")}.</p>
        </Section>
      </div>
    </main>
  );
}
