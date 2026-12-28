import { ChartNoAxesColumn, Users } from "lucide-react";
import Link from "@/components/layout/Link";
import { notFound } from "next/navigation";
import { getEventMatch, type EventStats } from "@/lib/platform/queries";
import { ShotMap } from "@/components/shots/ShotMap";
import { fullDate, num, pct } from "@/lib/format";

export const dynamic = "force-static";
/** Kept once someone has opened it. */
export const generateStaticParams = () => [] as { id: string }[];
type Props = { params: Promise<{ id: string }> };
const load = async (p: Props["params"]) => getEventMatch(Number((await p).id) || 0);

export async function generateMetadata({ params }: Props) { const d = await load(params); return { title: d ? `${d.match.home} v ${d.match.away} shots | Formbook` : "Match not found | Formbook" }; }

const ROWS: [string, (s: EventStats) => number, (v: number) => string][] = [
  ["Share of passes", (s) => s.possession, pct], ["Passes", (s) => s.passes, num], ["Pass completion", (s) => s.passes_completed / (s.passes || 1), pct], ["Completed passes in the final third", (s) => s.final_third_passes, num], ["Balls into the box", (s) => s.box_entries, num],
  ["Expected goals, open play", (s) => s.open_play_xg, (v) => v.toFixed(2)], ["Expected goals, set pieces", (s) => s.set_piece_xg, (v) => v.toFixed(2)], ["Pressures", (s) => s.pressures, num], ["Pressures high up the pitch", (s) => s.high_pressures, num], ["Tackles", (s) => s.tackles, num], ["Interceptions", (s) => s.interceptions, num],
];

export default async function ShotPage({ params }: Props) {
  const d = await load(params);
  if (!d) notFound();
  const { match: m, home, away, shots } = d;
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link href="/shots" className="link text-sm">All shot maps</Link>
      <h1 className="mt-3 font-display text-2xl font-bold sm:text-3xl">{m.home} {m.hg}–{m.ag} {m.away}</h1>
      <p className="mt-1 text-sm text-foreground-muted">{m.comp}, {fullDate(m.date)}{d.venue && `, ${d.venue}`}. Expected goals {m.xh.toFixed(2)}–{m.xa.toFixed(2)}.</p>
      <section className="panel mt-6 p-4 sm:p-6"><ShotMap shots={shots} home={m.home} away={m.away} /></section>
      <section className="panel mt-5 p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><ChartNoAxesColumn size={19} aria-hidden="true" /></span>Team numbers</h2>
        <table className="mt-3 w-full text-sm"><thead className="text-xs"><tr><th className="py-2 text-left font-semibold text-home">{m.home}</th><th /><th className="py-2 text-right font-semibold text-away">{m.away}</th></tr></thead><tbody>{ROWS.map(([l, get, show]) => { const h = get(home.stats), a = get(away.stats), t = h + a || 1; return <tr key={l} className="border-t border-panel-border"><td className="w-16 py-2 font-mono font-semibold">{show(h)}</td><td className="px-2"><span className="block text-center text-xs text-foreground-muted">{l}</span><span className="mt-1 flex h-1.5 gap-[2px]" aria-hidden="true"><span style={{ width: `${(h / t) * 100}%`, background: "var(--home-color)" }} className="rounded-l-sm" /><span className="flex-1 rounded-r-sm" style={{ background: "var(--away-color)" }} /></span></td><td className="w-16 py-2 text-right font-mono font-semibold">{show(a)}</td></tr>; })}</tbody></table></section>
      <section className="panel mt-5 p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Users size={19} aria-hidden="true" /></span>Starting line-ups</h2><div className="mt-3 grid gap-6 sm:grid-cols-2">{[[m.home, home.lineup], [m.away, away.lineup]].map(([n, l]) => <div key={n as string}><h3 className="font-semibold">{n as string}</h3><ul className="mt-2 space-y-1 text-sm">{(l as typeof home.lineup).map((p) => <li key={p.player} className="flex gap-3"><span className="w-6 text-right font-mono text-foreground-muted">{p.shirt}</span><span>{p.player}</span><span className="ml-auto text-xs text-foreground-muted">{p.position}</span></li>)}</ul></div>)}</div></section>
      <p className="mt-5 text-sm text-foreground-muted">Data: <a className="link" href="https://statsbomb.com" target="_blank" rel="noopener noreferrer">StatsBomb</a> open data.</p>
    </main>
  );
}
