import { CircleHelp, Flame, Goal, House, Plane, Scale, Snowflake, Swords, type LucideIcon } from "lucide-react";
import Link from "@/components/layout/Link";
import type { MatchCard, Signal } from "@/lib/platform/queries";
import { Crest } from "@/components/layout/Crest";
import { confidenceWord, day, pct, time } from "@/lib/format";

export type Lens = "result" | "goals" | "score";

export const SIGNALS: Record<Signal, { label: string; help: string; icon: LucideIcon }> = {
  home: { label: "Strong home win", icon: House, help: "Calls this confident won often enough in testing to back it up." },
  away: { label: "Strong away win", icon: Plane, help: "Calls this confident won often enough in testing to back it up." },
  draw: { label: "Draw in play", icon: Scale, help: "Draw chance of 30% or more with no clear favourite." },
  over: { label: "High scoring", icon: Flame, help: "Over 2.5 goals at 60% or more." },
  under: { label: "Low scoring", icon: Snowflake, help: "Under 2.5 goals at 58% or more." },
  btts: { label: "Both to score", icon: Goal, help: "Both teams scoring at 58% or more." },
  market: { label: "Differs from bookmakers", icon: Swords, help: "At least 8 points away from the bookmakers' average on one result. The bookmakers are usually closer." },
  uncertain: { label: "Uncertain", icon: CircleHelp, help: "Thin data, or the models disagree with each other." },
};

function Cell({ code, name, value, tone, top }: { code: string; name: string; value: string; tone: string; top: boolean; }) {
  return (
    <span className="coupon-cell flex h-11 w-full flex-col items-center justify-center leading-none" data-top={top} style={{ "--fill": value.endsWith("%") ? value : "0%", "--tone": tone } as React.CSSProperties} title={`${name}: ${value}`}>
      <span className="text-[0.65rem] font-semibold opacity-80" aria-hidden="true">{code}</span>
      <span className="font-mono text-sm font-bold"><span className="sr-only">{name} </span>{value}</span>
    </span>
  );
}

export function OutcomeCells({ m, lens = "result" }: { m: MatchCard; lens?: Lens }) {
  if (lens === "goals") return (
    <>
      <Cell code="Over 2.5" name="Over 2.5 goals" value={pct(m.over25)} tone="var(--home-color)" top={m.over25 >= 0.5} />
      <Cell code="Under 2.5" name="Under 2.5 goals" value={pct(1 - m.over25)} tone="var(--away-color)" top={m.over25 < 0.5} />
      <Cell code="Both score" name="Both teams score" value={pct(m.btts)} tone="var(--warning)" top={false} />
    </>
  );
  if (lens === "score") return (
    <>
      <Cell code="Likeliest" name="Most likely score" value={`${m.score[0]}–${m.score[1]}`} tone="var(--home-color)" top />
      <Cell code="Chance" name="Chance of that score" value={pct(m.scoreP)} tone="var(--home-color)" top={false} />
      <Cell code="Exp. goals" name="Expected goals" value={`${m.xg[0].toFixed(1)}–${m.xg[1].toFixed(1)}`} tone="var(--draw-color)" top={false} />
    </>
  );
  const best = m.p.indexOf(Math.max(...m.p));
  return (
    <>
      <Cell code="1" name={`${m.home.name} win`} value={pct(m.p[0])} tone="var(--home-color)" top={best === 0} />
      <Cell code="X" name="Draw" value={pct(m.p[1])} tone="var(--draw-color)" top={best === 1} />
      <Cell code="2" name={`${m.away.name} win`} value={pct(m.p[2])} tone="var(--away-color)" top={best === 2} />
    </>
  );
}

/** The three results as one bar: the wider the part, the likelier the result. */
export function ResultBar({ m, tall = false }: { m: MatchCard; tall?: boolean }) {
  const best = m.p.indexOf(Math.max(...m.p)), parts = [[m.home.name + " win", "var(--home-color)"], ["Draw", "var(--draw-color)"], [m.away.name + " win", "var(--away-color)"]] as const;
  return (
    <span className="block">
      <span className="flex justify-between font-mono text-sm">{m.p.map((p, i) => <span key={i} className={best === i ? "font-extrabold" : "text-foreground-muted"}><span className="sr-only">{parts[i][0]} </span>{pct(p)}</span>)}</span>
      <span className={`mt-1 flex gap-[2px] overflow-hidden rounded-full ${tall ? "h-3" : "h-2"}`} aria-hidden="true">{m.p.map((p, i) => <span key={i} title={`${parts[i][0]}: ${pct(p)}`} style={{ width: `${p * 100}%`, background: parts[i][1], opacity: best === i ? 1 : 0.55 }} />)}</span>
    </span>
  );
}

export function SignalTag({ signal }: { signal: Signal }) {
  const { icon: Icon, label, help } = SIGNALS[signal];
  return <span title={help} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${signal === "uncertain" ? "bg-warning/15 text-warning" : "bg-background-elevated text-accent-bright"}`}><Icon size={13} aria-hidden="true" />{label}</span>;
}

/** One match in a list. The whole row is the link. */
export function CouponRow({ m, lens = "result", showDay = false, showLeague = false, action }: { m: MatchCard; lens?: Lens; showDay?: boolean; showLeague?: boolean; action?: React.ReactNode }) {
  return (
    <li className="relative grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 rounded-2xl border border-panel-border bg-panel px-4 py-3.5 transition-colors hover:border-accent hover:bg-panel-hover md:grid-cols-[4rem_1fr_15rem_auto]">
      <div className="order-1 col-span-2 flex items-baseline gap-2 text-xs text-foreground-muted md:order-none md:col-span-1 md:block">
        <span className="font-display text-lg font-bold text-foreground md:block">{time(m.kickoff)}</span>
        {showDay && <span className="md:block">{day(m.kickoff ?? m.date)}</span>}
      </div>
      <Link href={`/match/${m.id}`} className="order-2 min-w-0 after:absolute after:inset-0 md:order-none">
        <span className="flex items-center gap-2.5 font-semibold"><Crest name={m.home.name} src={m.home.crest} size={28} /><span className="truncate">{m.home.name}</span></span>
        <span className="mt-1.5 flex items-center gap-2.5 font-semibold"><Crest name={m.away.name} src={m.away.crest} size={28} /><span className="truncate">{m.away.name}</span></span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-foreground-muted">
          {showLeague && <span className="mr-1">{m.compName}</span>}
          {m.signals.slice(0, 2).map((x) => <SignalTag key={x} signal={x} />)}
          {confidenceWord(m.confidence) === "Low" && !m.signals.includes("uncertain") && <span>Little data</span>}
        </span>
      </Link>
      <div className="order-4 col-span-2 md:order-none md:col-span-1">{lens === "result" ? <ResultBar m={m} /> : <div className="grid grid-cols-3 gap-1"><OutcomeCells m={m} lens={lens} /></div>}</div>
      <div className="relative z-10 order-3 md:order-none">{action}</div>
    </li>
  );
}
