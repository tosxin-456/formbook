import { notFound } from "next/navigation";
import { BrainCircuit, ChartLine, Gauge, Goal, Layers, ListChecks, Radio, ShieldCheck, Target, TrendingDown, Trophy } from "lucide-react";
import Link from "@/components/layout/Link";
import { getBacktestRows, getHistory, getModelVersions, getPredictionCounts, getReport } from "@/lib/platform/queries";
import { againstOriginal } from "@/lib/platform/original";
import { Calibration } from "@/components/performance/Calibration";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { TrendChart } from "@/components/charts/TrendChart";
import { SetupNotice } from "@/components/match/SetupNotice";
import { fullDate, num, pct, signed, stamp } from "@/lib/format";

export const metadata = { title: "Track record | Formbook" };
export const dynamic = "force-static";
export const generateStaticParams = () => [{ comp: [] as string[] }, ...(getReport()?.competitions ?? []).map((c) => ({ comp: [c.id] }))];

const GROUPS: Record<string, string> = { form: "Recent results", goals: "Goal averages", shots: "Shots", finishing: "Finishing and goalkeeping", venue: "Home and away record", corners: "Corners", schedule: "Rest and congestion", h2h: "Past meetings", context: "League level and stage of season" };
const th = "px-4 py-2.5 font-semibold", td = "px-4 py-2", n = "text-right font-mono";

export default async function PerformancePage({ params }: { params: Promise<{ comp?: string[] }> }) {
  const r = getReport();
  if (!r) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><h1 className="mb-6 font-display text-3xl font-bold">Track record</h1><SetupNotice what="results" /></main>;
  const asked = (await params).comp?.[0], comp = asked ?? (r.competitions.find((c) => c.id === "ENG1") ? "ENG1" : r.competitions[0].id);
  if (!r.competitions.some((c) => c.id === comp)) notFound();
  const history = getHistory(), counts = getPredictionCounts()!, versions = getModelVersions(), old = againstOriginal(r.id), rows = getBacktestRows(comp, 40);
  const ens = r.models[0].test, base = r.models.find((m) => m.id === "base-rate")!.test;
  const right = history.filter((h) => h.p.indexOf(Math.max(...h.p)) === (h.result![0] > h.result![1] ? 0 : h.result![0] === h.result![1] ? 1 : 2)).length;
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Track record</h1>
      <p className="mt-2 max-w-prose text-foreground-muted">Tested on {num(ens.n)} matches from {fullDate(r.splits.test)} to {fullDate(r.splits.end)}. The models learned only from earlier seasons, and each match was predicted from what was known the day before.</p>

      <section className="panel mt-6 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><ShieldCheck size={19} aria-hidden="true" /></span>What it can and can&apos;t do</h2>
        <ul className="mt-3 max-w-prose list-disc space-y-2 pl-5 text-sm">
          <li>It called <b>{pct(ens.accuracy)}</b> of results correctly. Always picking the home side gets {pct(base.accuracy)}.</li>
          <li>Its percentages can be taken at face value: across all results they were off by {(r.calibrationError * 100).toFixed(1)} points on average.</li>
          {r.market && <li>The <b>bookmakers are still better</b>: {pct(r.market.market.accuracy)} of results against {pct(r.market.model.accuracy)} on the same {num(r.market.n)} matches, with a lower error score too ({r.market.market.logLoss.toFixed(3)} against {r.market.model.logLoss.toFixed(3)}).</li>}
          <li>Combining models helps, barely. The gain over {r.ensembleVsBest.best.toLowerCase()} alone is {r.ensembleVsBest.diff.toFixed(4)}, {r.ensembleVsBest.low > 0 ? "small but consistent" : "within the range of luck"}.</li>
          <li>The exact score came in {pct(r.scoreline.exact)} of the time, and one of its top three scores {pct(r.scoreline.top3)}. Saying 1–1 every time would get {pct(r.scoreline.alwaysOneOne)}.</li>
          {old && <li>On {num(old.n)} Premier League matches it scored {old.platform.logLoss.toFixed(3)} against {old.original.logLoss.toFixed(3)} for the app&apos;s original model ({old.platform.logLoss < old.original.logLoss ? "better" : "worse"}; lower is better), with {pct(old.platform.accuracy)} of results right against {pct(old.original.accuracy)}. <Link className="link" href="/backtest">Replay the original by gameweek</Link></li>}
        </ul>
      </section>

      <section className="panel mt-5 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Radio size={19} aria-hidden="true" /></span>Live predictions</h2>
        <p className="mt-1 text-sm text-foreground-muted">{num(counts.total)} saved since {counts.first ? stamp(counts.first) : "never"}, covering {num(counts.fixtures)} matches; {num(counts.waiting)} are still to be played. Saved predictions can&apos;t be edited or deleted.</p>
        {history.length === 0 ? <p className="mt-4 rounded-md bg-background p-4 text-sm">None of these matches has finished yet. Results appear here after the next refresh, scored against the last prediction made before kickoff.</p> : (<>
          <p className="mt-3 text-sm"><b>{right} of {history.length}</b> results called correctly{history.length < 100 && ". Too few to judge the model by"}.</p>
          <ul className="mt-3 max-h-96 divide-y divide-panel-border overflow-auto text-sm">{history.map((h) => <li key={h.id}><Link href={`/match/${h.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 py-2 hover:bg-background sm:grid-cols-[6rem_1fr_auto_9rem]"><span className="text-xs text-foreground-muted">{fullDate(h.date)}</span><span>{h.home} <b className="font-mono">{h.result![0]}–{h.result![1]}</b> {h.away}</span><span className="text-xs text-foreground-muted">said {h.score[0]}–{h.score[1]}</span><span className="text-right font-mono text-xs">{h.p.map(pct).join(" / ")}</span></Link></li>)}</ul></>)}
      </section>

      <section className="panel mt-5 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><BrainCircuit size={19} aria-hidden="true" /></span>Model against model</h2>
        <p className="mt-1 max-w-prose text-sm text-foreground-muted">The error score (log loss) punishes confident mistakes; lower is better. Football is hard to predict, so small differences are normal.</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[32rem] text-sm">
          <thead className="text-left text-xs text-foreground-muted"><tr><th className={th}>Model</th><th className={`${th} text-right`}>Error score</th><th className={`${th} text-right`}>Results right</th><th className={`${th} text-right`}>Say in the mix</th></tr></thead>
          <tbody>
            {r.market && <tr className="border-t border-panel-border bg-background/70"><td className={`${td} font-semibold`}>Bookmakers&apos; average, for reference</td><td className={`${td} ${n}`}>{r.market.market.logLoss.toFixed(4)}</td><td className={`${td} ${n}`}>{(r.market.market.accuracy * 100).toFixed(1)}%</td><td /></tr>}
            {[...r.models].sort((a, b) => a.test.logLoss - b.test.logLoss).map((m) => <tr key={m.id} className={`border-t border-panel-border ${m.id === "ensemble" ? "bg-accent-dim font-bold" : ""}`}><td className={td}>{m.label}</td><td className={`${td} ${n}`}>{m.test.logLoss.toFixed(4)}</td><td className={`${td} ${n}`}>{(m.test.accuracy * 100).toFixed(1)}%</td><td className={`${td} ${n}`}>{m.weight == null ? "" : m.weight ? m.weight.toFixed(2) : "None"}</td></tr>)}
          </tbody></table></div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <ChartPanel icon={Target} title="Do the percentages hold up?" subtitle="Dots on the dashed line mean things happened exactly as often as the model said."><Calibration report={r} /></ChartPanel>
        <ChartPanel icon={ChartLine} title="Results called correctly, by month" subtitle="Months with at least 100 matches.">
          <TrendChart labels={r.months.map((m) => new Date(`${m.month}-15`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }))} series={[{ name: "Results right", color: "#3d9bf0", values: r.months.map((m) => Math.round(m.accuracy * 1000) / 10) }]} yMin={30} yMax={70} suffix="%" decimals={1} height={300} ariaLabel="Share of results called correctly each month" />
        </ChartPanel>
      </div>

      <section className="panel mt-5 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><TrendingDown size={19} aria-hidden="true" /></span>Betting on the gaps lost money</h2>
        <p className="mt-1 max-w-prose text-sm text-foreground-muted">£1 on every result where the model&apos;s chance made the average price look generous. The bigger the supposed edge, the bigger the loss, because a large gap usually means the model is missing something.</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[30rem] text-sm"><thead className="text-left text-xs text-foreground-muted"><tr><th className={th}>Edge claimed</th><th className={`${th} text-right`}>Bets</th><th className={`${th} text-right`}>Return per £1</th><th className={`${th} text-right`}>Likely range</th></tr></thead>
          <tbody>{r.value.map((v) => <tr key={v.edge} className="border-t border-panel-border"><td className={td}>{v.edge}</td><td className={`${td} ${n}`}>{num(v.bets)}</td><td className={`${td} ${n} font-bold ${v.roi < 0 ? "text-danger" : ""}`}>{signed(v.roi * 100, 1)}p</td><td className={`${td} ${n}`}>{signed(v.roiLow * 100, 1)}p to {signed(v.roiHigh * 100, 1)}p</td></tr>)}</tbody></table></div>
      </section>

      <section className="panel mt-5 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Goal size={19} aria-hidden="true" /></span>Other predictions</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[34rem] text-sm"><thead className="text-left text-xs text-foreground-muted"><tr><th className={th}>Prediction</th><th className={`${th} text-right`}>Matches</th><th className={`${th} text-right`}>Error score</th><th className={`${th} text-right`}>Using averages only</th><th className={`${th} text-right`}>Percentages off by</th></tr></thead>
          <tbody>{r.markets.map((m) => <tr key={m.id} className="border-t border-panel-border"><td className={td}>{m.label}</td><td className={`${td} ${n}`}>{num(m.n)}</td><td className={`${td} ${n} font-bold`}>{m.logLoss.toFixed(4)}</td><td className={`${td} ${n}`}>{m.baseLogLoss.toFixed(4)}</td><td className={`${td} ${n}`}>{(m.calibrationError * 100).toFixed(1)} pts</td></tr>)}</tbody></table></div>
        <p className="mt-3 max-w-prose text-sm text-foreground-muted">Goal markets are much harder than results: the improvement on simple averages is slim.{r.goalDrift?.used && ` Goals have been running ${Math.abs((r.goalDrift.scale - 1) * 100).toFixed(1)}% ${r.goalDrift.scale > 1 ? "above" : "below"} what the ratings expect over the last year, and live predictions are adjusted for that.`}</p>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="panel p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Gauge size={19} aria-hidden="true" /></span>Does data confidence mean anything?</h2>
          <table className="mt-4 w-full text-sm"><thead className="text-left text-xs text-foreground-muted"><tr><th className="py-2 font-semibold">Confidence</th><th className="py-2 text-right font-semibold">Matches</th><th className="py-2 text-right font-semibold">Results right</th><th className="py-2 text-right font-semibold">Off by</th></tr></thead><tbody>{r.confidence.map((c) => <tr key={c.label} className="border-t border-panel-border"><td className="py-2">{c.label}</td><td className={n}>{num(c.n)}</td><td className={n}>{pct(c.accuracy)}</td><td className={n}>{(c.calibrationError * 100).toFixed(1)} pts</td></tr>)}</tbody></table>
          <p className="mt-3 text-sm text-foreground-muted">Percentages are less reliable when confidence is low. High and medium perform about the same, so don&apos;t read “high” as “likely to be right”.</p></section>
        <section className="panel p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><ListChecks size={19} aria-hidden="true" /></span>Which information earned its place</h2>
          <ul className="mt-4 text-sm">{[...r.ablation].sort((a, b) => b.delta - a.delta).map((a) => <li key={a.group} className="flex justify-between gap-3 border-t border-panel-border py-2"><span>{GROUPS[a.group] ?? a.group}</span><span className={a.kept ? "font-semibold text-accent" : "text-foreground-muted"}>{a.kept ? "Kept" : "Dropped, didn't help"}</span></li>)}</ul>
          <p className="mt-3 text-sm text-foreground-muted">Each was removed in turn to see whether predictions for 2022-23 got worse. Team strength does most of the work.</p></section>
      </div>

      <section className="panel mt-5 p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Trophy size={19} aria-hidden="true" /></span>By league</h2>
        <p className="mt-1 text-sm text-foreground-muted">Most predictable first, judged by the gain over simply knowing how often home sides win there. Choose a league to see its recent test predictions.</p>
        <div className="mt-4 max-h-96 overflow-auto"><table className="w-full min-w-[30rem] text-sm"><thead className="sticky top-0 bg-panel text-left text-xs text-foreground-muted"><tr><th className={th}>League</th><th className={`${th} text-right`}>Matches</th><th className={`${th} text-right`}>Results right</th><th className={`${th} text-right`}>Gain on averages</th></tr></thead>
          <tbody>{r.competitions.map((c) => <tr key={c.id} className={`border-t border-panel-border ${c.id === comp ? "bg-accent-dim" : ""}`}><td className={td}><Link scroll={false} href={`/performance/${c.id}#league`} className="font-semibold hover:underline">{c.name}</Link></td><td className={`${td} ${n}`}>{num(c.n)}</td><td className={`${td} ${n}`}>{pct(c.accuracy)}</td><td className={`${td} ${n}`}>{((1 - c.logLoss / c.baseLogLoss) * 100).toFixed(1)}%</td></tr>)}</tbody></table></div>
        <h3 id="league" className="mt-6 scroll-mt-20 font-semibold">{r.competitions.find((c) => c.id === comp)?.name}: latest test predictions</h3>
        <ul className="mt-2 max-h-80 divide-y divide-panel-border overflow-auto text-sm">{rows.map((h) => { const y = h.result[0] > h.result[1] ? 0 : h.result[0] === h.result[1] ? 1 : 2, ok = h.p.indexOf(Math.max(...h.p)) === y; return <li key={h.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-2 sm:grid-cols-[6rem_1fr_9rem_5rem]"><span className="text-xs text-foreground-muted">{fullDate(h.date)}</span><span>{h.home} <b className="font-mono">{h.result[0]}–{h.result[1]}</b> {h.away}</span><span className="font-mono text-xs">{h.p.map(pct).join(" / ")}</span><span className={`text-right text-xs font-semibold ${ok ? "text-accent" : "text-foreground-muted"}`}>{ok ? "Right" : "Wrong"}</span></li>; })}</ul>
      </section>

      <section className="panel mt-5 p-5 sm:p-6"><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Layers size={19} aria-hidden="true" /></span>Model versions</h2><ul className="mt-3 text-sm">{versions.map((v) => <li key={v.id} className="flex flex-wrap justify-between gap-x-4 border-t border-panel-border py-2"><span className="font-semibold">{v.id}{v.active ? " (in use)" : ""}</span><span className="text-foreground-muted">Learned from matches up to {fullDate(v.trained_through)}</span><span>{num(v.predictions)} predictions</span></li>)}</ul></section>
    </main>
  );
}
