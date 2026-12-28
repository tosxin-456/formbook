import { rankHref, reportHref } from "@/lib/paths";
import { ArrowLeft, ChartNoAxesColumn, ClipboardList, Database, History, ListChecks, Scale, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/layout/Link";
import { notFound } from "next/navigation";
import { Crest, Flag } from "@/components/layout/Crest";
import { Face, PctBar } from "@/components/scoring/Bits";
import { day, fullDate, num } from "@/lib/format";
import { getReportCard, rank, type Slice } from "@/lib/platform/scoring/data";
import { trustWord } from "@/lib/platform/scoring/engine";
import { MODELS, PROFILE, show, STAT, type Family } from "@/lib/platform/scoring/metrics";
import { ROLE_NAMES, type Role } from "@/lib/platform/squadRoles";

export const dynamic = "force-static";
/** Everyone near the top of a list is ready-made. Other reports are kept once someone has opened them. */
export const generateStaticParams = () => ["all", "fpl"].flatMap((pool) => MODELS.flatMap((m) => rank({ pool, model: m.id })?.rows ?? [])).map(({ e }) => ({ key: e.key, as: [e.model] }));
type Props = { params: Promise<{ key: string; as?: string[] }> };
const load = async (p: Props["params"]) => { const { key, as } = await p; return getReportCard(decodeURIComponent(key), as?.[0]); };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load(params);
  return { title: r ? `${r.e.name}: player report | Formbook` : "Player report | Formbook" };
}
const FAMILIES: Family[] = ["Goalkeeping", "Defending", "In the air", "Mistakes", "Moving the ball", "Keeping the ball", "Creating", "Scoring"];
const SOURCE: Record<string, string> = { statsbomb: "StatsBomb open data", fpl: "the Fantasy Premier League feed", "api-football": "API-Football" };

function Title({ icon: Icon, children }: { icon: typeof Scale; children: React.ReactNode }) {
  return <h2 className="flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Icon size={19} aria-hidden="true" /></span>{children}</h2>;
}
function Slices({ rows, name }: { rows: Slice[]; name: (l: string) => string }) {
  return (
    <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[30rem] text-sm"><thead><tr className="text-left text-xs text-foreground-muted"><th className="py-2 pr-3 font-normal" /><th className="pr-3 font-normal">Minutes</th>{rows[0].values.map((v) => <th key={v.id} className="pr-3 font-normal">{STAT.get(v.id)!.name}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-panel-border"><th className="py-2.5 pr-3 text-left font-semibold">{name(r.label)}</th><td className="pr-3">{num(Math.round(r.minutes))}</td>{r.values.map((v) => <td key={v.id} className="pr-3">{v.value == null ? "Too few" : show(STAT.get(v.id)!, v.value)}</td>)}</tr>)}</tbody></table></div>
  );
}

export default async function ReportPage({ params }: Props) {
  const r = await load(params), as = (await params).as;
  if (!r || as?.[1] || (as?.[0] && as[0] !== r.e.model)) notFound();
  const { e } = r, s = e.scored, m = MODELS.find((x) => x.id === e.model)!, ids = PROFILE[e.model].filter((id) => s.marks[id]), head = STAT.get(r.headline)!, played = r.matches.filter((x) => x.value != null), top = Math.max(...played.map((x) => x.value!), r.typical ?? 0, 0.01);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link href={rankHref({ in: r.pool.id, position: e.model })} className="link inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16} aria-hidden="true" />{m.plural}, {r.pool.label}</Link>
      <header className="mt-2 flex flex-wrap items-center gap-5 rounded-3xl border border-panel-border bg-gradient-to-br from-[#2a3190] to-panel p-5 sm:p-7">
        <Face e={e} size={104} />
        <div className="min-w-0 flex-1"><h1 className="break-words font-display text-3xl sm:text-5xl">{e.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">{e.clubs.map((c) => <span key={c.id} className="flex items-center gap-1.5"><Crest name={c.name} src={c.crest} size={20} />{c.name}</span>)}{e.nation && <span className="flex items-center gap-1.5"><Flag country={e.nation} size={18} />{e.nation}</span>}</p>
          <p className="mt-1 text-sm text-foreground-muted">{ROLE_NAMES[e.role]}, {e.league} {e.season}, {e.games} {e.games === 1 ? "game" : "games"}, {num(Math.round(e.minutes))} minutes, {e.age != null ? `aged ${e.age} then` : "age not recorded"}</p>
        </div>
        <div className="text-center"><p className="font-display text-6xl">{s.score == null ? "None" : s.score.toFixed(0)}</p><p className="text-sm">{s.score == null ? "Not enough recorded to score" : <>out of 100<br />Number {s.rank} of {s.of}, better than {s.percentile}%</>}</p></div>
      </header>
      {r.others.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">Also played as {r.others.map((o) => <Link key={o.model} className="btn" href={reportHref(o.key, o.model)}>{MODELS.find((x) => x.id === o.model)!.name}, {num(Math.round(o.minutes))} minutes</Link>)}</p>}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="panel p-5 sm:p-6"><Title icon={ClipboardList}>In words</Title><div className="mt-4 space-y-3">{r.text.map((t) => <p key={t}>{t}</p>)}</div>
          <Link href={`/players/compare?ids=${encodeURIComponent(e.key)}`} className="btn mt-5">Compare with someone</Link></section>
        <section className="panel p-5 sm:p-6"><Title icon={Scale}>{s.score == null ? "What the score would need" : "How the score is built"}</Title>
          <ul className="mt-4 space-y-3">{s.parts.map((p) => <li key={p.name}><p className="mb-1 flex justify-between gap-3 text-sm"><span>{p.name} <span className="text-foreground-muted">{p.weight}%</span></span><b>{p.score == null ? "Not recorded" : Math.round(p.score)}</b></p><PctBar pct={p.score} label={p.name} /></li>)}</ul>
          <p className="mt-4 text-xs text-foreground-muted">The percentages say how much each part counts. They&apos;re a judgement, not a law of football. <Link href="/players/weights" className="link">See or change them</Link>.</p></section>
      </div>

      <section className="panel mt-5 p-5 sm:p-6"><Title icon={ListChecks}>Every figure</Title>
        <p className="mt-2 max-w-prose text-sm text-foreground-muted">Bars show the share of {num(r.peers)} {m.plural.toLowerCase()} he beats; the line is the halfway mark. For things you want less of, a longer bar still means better. Ranks allow for how much he played.</p>
        <div className="mt-4 grid gap-x-10 gap-y-7 md:grid-cols-2">{FAMILIES.map((f) => { const l = ids.filter((id) => STAT.get(id)!.family === f); return l.length ? <div key={f}><h3 className="font-display text-lg">{f}</h3><ul className="mt-2 space-y-3">{l.map((id) => { const x = STAT.get(id)!, k = s.marks[id]; return <li key={id}><p className="mb-1 flex justify-between gap-3 text-sm"><span title={x.help}>{x.name}</span><b>{show(x, k.value)}</b></p><PctBar pct={k.pct} label={x.name} /><p className="mt-1 text-xs text-foreground-muted">{x.help}</p></li>; })}</ul></div> : null; })}</div>
      </section>

      {played.length > 2 && <section className="panel mt-5 p-5 sm:p-6"><Title icon={ChartNoAxesColumn}>Match by match</Title>
        <p className="mt-2 max-w-prose text-sm text-foreground-muted">{head.name}, per 90 minutes. The line is the average {m.name.toLowerCase()} here.{r.beat && ` He beat it in ${r.beat[0]} of the ${r.beat[1]} games he played an hour or more.`}</p>
        <div className="relative mt-5 flex h-40 items-end gap-0.5" role="img" aria-label={`${head.name} in ${played.length} matches. The table below has each one.`}>
          {played.map((x) => <span key={x.fixture} title={`${day(x.date)} ${x.home ? "v" : "at"} ${x.opponent}: ${show(head, x.value!)}, ${Math.round(x.minutes)} minutes`} className={`min-w-0.5 flex-1 rounded-t ${x.minutes < 60 ? "bg-accent/40" : "bg-accent"}`} style={{ height: `${Math.max(1, (100 * x.value!) / top)}%` }} />)}
          {r.typical != null && <span className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-warning" style={{ bottom: `${(100 * r.typical) / top}%` }} />}
        </div><p className="mt-2 text-xs text-foreground-muted">Paler bars are games under an hour.</p>
        <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Show the matches</summary><div className="overflow-x-auto"><table className="w-full min-w-[30rem] text-sm"><thead><tr className="text-left text-xs text-foreground-muted"><th className="py-2 font-normal">Date</th><th className="font-normal">Opponent</th><th className="font-normal">Score</th><th className="font-normal">Minutes</th><th className="font-normal">Position</th><th className="font-normal">{head.name}</th></tr></thead><tbody>{r.matches.map((x) => <tr key={x.fixture} className="border-t border-panel-border"><td className="py-2">{day(x.date)}</td><td>{x.home ? "v" : "at"} {x.opponent}</td><td>{x.gf}–{x.ga}</td><td>{Math.round(x.minutes)}</td><td>{x.role ? ROLE_NAMES[x.role] : "Not recorded"}</td><td>{x.value == null ? "None" : show(head, x.value)}</td></tr>)}</tbody></table></div></details>
      </section>}

      {(r.halves.length > 0 || r.byClub.length > 0 || r.byRole.length > 0) && <section className="panel mt-5 p-5 sm:p-6"><Title icon={TrendingUp}>Better or worse?</Title>
        {r.halves.length > 0 && <><h3 className="mt-4 font-semibold">As the competition went on</h3><Slices rows={r.halves} name={(l) => l} /></>}
        {r.byClub.length > 0 && <><h3 className="mt-5 font-semibold">Before and after his move</h3><Slices rows={r.byClub} name={(l) => l} /></>}
        {r.byRole.length > 0 && <><h3 className="mt-5 font-semibold">In each position</h3><Slices rows={r.byRole} name={(l) => ROLE_NAMES[l as Role]} /></>}</section>}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {r.near.length > 1 && <section className="panel p-5 sm:p-6"><Title icon={ListChecks}>Ranked around him</Title><ol className="mt-3">{r.near.map((x) => <li key={x.key} className={`flex items-center gap-3 border-t border-panel-border py-2.5 first:border-0 ${x === e ? "font-bold" : ""}`}><span className="w-7 text-foreground-muted">{x.scored.rank}</span><Face e={x} size={34} /><Link className="min-w-0 flex-1 hover:underline" href={reportHref(x.key, x.model)}>{x.name}</Link>{x !== e && <Link className="link text-xs font-normal" href={`/players/compare?ids=${encodeURIComponent(`${e.key},${x.key}`)}`}>Compare</Link>}<span>{x.scored.score!.toFixed(0)}</span></li>)}</ol></section>}
        <section className="panel p-5 sm:p-6"><Title icon={History}>In other competitions</Title>
          {r.history.length > 1 ? <><ul className="mt-3">{r.history.map((x) => <li key={`${x.key}${x.model}`} className={`flex items-center gap-3 border-t border-panel-border py-2.5 first:border-0 ${x === e ? "font-bold" : ""}`}><Link className="min-w-0 flex-1 hover:underline" href={reportHref(x.key, x.model)}>{x.league} {x.season}<span className="block text-xs font-normal text-foreground-muted">{MODELS.find((k) => k.id === x.model)!.name}, {num(Math.round(x.minutes))} minutes</span></Link><span>{x.scored.score == null ? <span className="text-xs text-foreground-muted">No score</span> : x.scored.score.toFixed(0)}</span></li>)}</ul><p className="mt-3 text-xs text-foreground-muted">Each score compares him with that competition&apos;s players, so a rise can also mean weaker opposition. Seasons are never added together.</p></> : <p className="mt-3 text-sm text-foreground-muted">This is the only competition we hold for him.</p>}</section>
      </div>

      <section className="panel mt-5 p-5 sm:p-6"><Title icon={Database}>What this rests on</Title>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-foreground-muted">Recorded</dt><dd className="font-semibold">{Math.round(100 * s.completeness)}% of what we look for</dd></div>
          <div><dt className="text-foreground-muted">Trust, given his minutes</dt><dd className="font-semibold">{trustWord(s.trust)}</dd></div>
          <div><dt className="text-foreground-muted">Source</dt><dd className="font-semibold">{SOURCE[e.source]}{r.importedAt && `, read ${fullDate(r.importedAt)}`}</dd></div>
          {r.team && <><div><dt className="text-foreground-muted">His team&apos;s share of passes</dt><dd className="font-semibold">{Math.round(100 * r.team.possession)}%</dd></div><div><dt className="text-foreground-muted">Team&apos;s share of final-third passes (field tilt)</dt><dd className="font-semibold">{Math.round(100 * r.team.tilt)}%</dd></div></>}
          {r.link && <div><dt className="text-foreground-muted">Matched to other sources</dt><dd className="font-semibold">{r.link}</dd></div>}
        </dl>
        {s.missing.length > 0 && <p className="mt-4 max-w-prose text-sm"><b>Not recorded:</b> {s.missing.map((x) => x.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())).join(", ")}.</p>}
        <p className="mt-3 max-w-prose text-xs text-foreground-muted">These figures show output, not talent, tactics or instructions. {e.source === "statsbomb" && "StatsBomb's open data is for research and non-commercial use."}</p>
      </section>
    </main>
  );
}
