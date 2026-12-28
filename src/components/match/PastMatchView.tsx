import { BrainCircuit, ChartNoAxesColumn, History, MapPin, Swords, Users, type LucideIcon } from "lucide-react";
import Link from "@/components/layout/Link";
import { versusHref } from "@/lib/paths";
import { getMeetings, type PastMatch } from "@/lib/platform/duel";
import { Crest, Flag } from "@/components/layout/Crest";
import { endingText, fullDate, pct } from "@/lib/format";
import { ResultRow } from "./ResultRow";

function Section({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) {
  return <section className="panel p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold sm:text-2xl"><span className="icon-tile"><Icon size={19} aria-hidden="true" /></span>{title}</h2><div className="mt-4">{children}</div></section>;
}

/** A finished match that was never predicted live: what happened, and what the model or bookmakers would have said. */
export function PastMatchView({ m }: { m: PastMatch }) {
  const end = endingText(m.ending, m.home.name, m.away.name), others = getMeetings(m.home.id, m.away.id).filter((x) => x.id !== m.id).slice(0, 6), actual = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
  const stats = [...(m.xg ? [{ label: "Expected goals", h: m.xg[0], a: m.xg[1] }] : []), ...m.stats], names = [`${m.home.name} win`, "Draw", `${m.away.name} win`];
  const before = [m.model && { who: "The model", p: m.model.p, note: `Likeliest score ${m.model.score[0]}–${m.model.score[1]}. Worked out later, using only matches played before this one.` }, m.market && { who: "The bookmakers", p: m.market, note: "From their average odds, with their margin taken out." }].filter((x) => !!x);
  return (
    <main>
      <section className="border-b border-panel-border bg-gradient-to-b from-[#23287a]/70 to-background">
        <div className="mx-auto max-w-4xl px-4 pb-8 pt-6 sm:px-6">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground-muted"><Link href={`/fixtures/past?comp=${m.comp}&season=${m.season}`} className="flex items-center gap-2 hover:underline"><Flag country={m.country} />{m.compName} {m.season}</Link>{m.round && <span>{m.round}</span>}<span>{fullDate(m.date)}</span>{m.venue && <span className="flex items-center gap-1"><MapPin size={14} aria-hidden="true" />{m.venue}</span>}</p>
          <h1 className="mt-7 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
            {[m.home, m.away].map((t, i) => <span key={t.id} className={`flex min-w-0 flex-col items-center gap-3 text-center ${i ? "order-3" : "order-1"}`}><Crest name={t.name} src={t.crest} size={84} /><span className="font-display text-lg leading-tight sm:text-3xl">{t.name}</span></span>)}
            <span className="order-2 whitespace-nowrap font-display text-4xl text-flood sm:text-5xl">{m.hg}–{m.ag}</span>
          </h1>
          <p className="mt-4 text-center text-sm text-foreground-muted">Full time{m.hthg != null && `, ${m.hthg}–${m.htag} at half time`}{end && `. ${end[0].toUpperCase()}${end.slice(1)}`}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2"><Link href={versusHref(m.home.id, m.away.id)} className="btn border-flood bg-flood text-ink"><Swords size={17} aria-hidden="true" />Compare these clubs now</Link>{m.hasShots && <Link href={`/shots/${m.id}`} className="btn">See every shot</Link>}</div>
        </div>
      </section>
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <Section title="Match statistics" icon={ChartNoAxesColumn}>
          {stats.length === 0 ? <p className="text-sm text-foreground-muted">Only the score was recorded for this match.</p> : (
            <ul>{stats.map((s) => { const t = s.h + s.a || 1; return <li key={s.label} className="border-t border-panel-border py-2.5 first:border-0"><span className="flex justify-between text-sm"><b className="font-mono">{s.label === "Expected goals" ? s.h.toFixed(2) : s.h}</b><span className="text-foreground-muted">{s.label}</span><b className="font-mono">{s.label === "Expected goals" ? s.a.toFixed(2) : s.a}</b></span><span className="mt-1.5 flex h-2 gap-[2px]" aria-hidden="true">{s.h + s.a === 0 ? <span className="flex-1 rounded-sm bg-background-elevated" /> : <><span className="rounded-l-sm bg-home" style={{ width: `${(100 * s.h) / t}%` }} /><span className="flex-1 rounded-r-sm bg-away" /></>}</span></li>; })}</ul>)}
        </Section>
        {before.length > 0 && (
          <Section title="What was expected" icon={BrainCircuit}>
            <div className="space-y-5">{before.map((b) => <div key={b.who}><h3 className="font-semibold">{b.who}</h3><ul className="mt-2 grid grid-cols-3 gap-2">{b.p.map((p, i) => <li key={names[i]} className="coupon-cell p-3" data-top={actual === i} style={{ "--fill": pct(p), "--tone": ["var(--home-color)", "var(--draw-color)", "var(--away-color)"][i] } as React.CSSProperties}><span className="block text-xs font-semibold">{names[i]}</span><span className="font-display text-2xl">{pct(p)}</span>{actual === i && <span className="block text-xs font-bold">This happened</span>}</li>)}</ul><p className="mt-2 text-xs text-foreground-muted">{b.note}</p></div>)}</div>
          </Section>)}
        {m.lineups && <Section title="Who started" icon={Users}><div className="grid gap-6 sm:grid-cols-2">{([[m.home.name, m.lineups.home, "var(--home-color)"], [m.away.name, m.lineups.away, "var(--away-color)"]] as const).map(([n, l, tone]) => <div key={n}><h3 className="font-semibold">{n}</h3><ul className="mt-2 space-y-1.5 text-sm">{l.map((p) => <li key={p.player} className="flex items-center gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-ink" style={{ background: tone }}>{p.shirt}</span><span>{p.player}</span><span className="ml-auto text-right text-xs text-foreground-muted">{p.position}</span></li>)}</ul></div>)}</div></Section>}
        {others.length > 0 && <Section title="Their other meetings" icon={History}><ul className="space-y-2">{others.map((x) => <ResultRow key={x.id} m={x} />)}</ul></Section>}
      </div>
    </main>
  );
}
