import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/layout/Link";
import { WeightsEditor } from "@/components/scoring/WeightsEditor";
import { num, stamp } from "@/lib/format";
import { getModel, getVersions } from "@/lib/platform/scoring/data";
import { DEFAULT_WEIGHTS, MODELS, NOT_CALCULATED, REPEATS } from "@/lib/platform/scoring/metrics";

export const metadata: Metadata = { title: "How scores are weighted | Formbook" };
export const dynamic = "force-static";

const STEPS = [
  ["Count", "Every action is turned into a rate for each 90 minutes, or a success rate. Defensive counts are scaled to an even share of the ball."],
  ["Steady", "A figure is pulled towards the position's average when few minutes stand behind it. How far depends on how much that figure repeats from one half of a season to the other, so a short hot streak can't outrank a full season."],
  ["Rank", "Each figure becomes a percentile against players in the same position and competition. Mistakes, fouls and lost balls count the other way round."],
  ["Weigh", "The percentiles are averaged using the weights below. That average is the score out of 100, so 50 is a typical player and nobody reaches 100."],
  ["Refuse", "If less than 70% of the weight is recorded, or fewer than 15 players qualify, there's no score."],
];

export default function WeightsPage() {
  const model = getModel(), versions = getVersions();
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link href="/players/rankings" className="link inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16} aria-hidden="true" />Player rankings</Link>
      <h1 className="mt-1 font-display text-3xl sm:text-4xl">How scores are weighted</h1>
      <p className="mt-2 max-w-prose text-foreground-muted">These weights are a judgement about what matters in each position. They&apos;re a starting point you can change, not the truth about football.</p>
      <ol className="mt-6 space-y-3">{STEPS.map(([a, b], i) => <li key={a} className="flex gap-4"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background-elevated font-display">{i + 1}</span><p className="max-w-prose"><b>{a}.</b> {b}</p></li>)}</ol>
      <h2 className="mt-10 font-display text-2xl">Does a score hold up?</h2>
      <p className="mt-1 max-w-prose text-sm text-foreground-muted">We scored the first and second halves of the 2015-16 season separately and checked whether the same players came out on top. 1 means the same order both times, 0 means no link. This was measured with the starting weights.</p>
      <ul className="panel mt-3 divide-y divide-panel-border px-5 text-sm">{MODELS.map((m) => <li key={m.id} className="flex justify-between gap-4 py-2.5"><span>{m.plural}</span><b>{REPEATS[m.id] == null ? "Too few to test" : REPEATS[m.id]!.toFixed(2)}</b></li>)}</ul>
      <p className="mt-3 max-w-prose text-sm text-foreground-muted">Goalkeeper scores don&apos;t hold up, so they never get more than low trust. Players in teams that keep the ball also tend to score higher, partly because those teams buy better players and partly because the ball gives them more to do.</p>
      <h2 className="mb-4 mt-10 font-display text-2xl">Change the weights</h2>
      <WeightsEditor key={model.id} start={model.weights} original={DEFAULT_WEIGHTS} needsToken={!!process.env.ADMIN_TOKEN} />
      <h2 className="mt-10 font-display text-2xl">Versions</h2>
      <p className="mt-1 text-sm text-foreground-muted">Old versions and the scores they gave are never overwritten.</p>
      {versions.length ? <ul className="panel mt-3 divide-y divide-panel-border px-5">{versions.map((v) => <li key={v.id} className="flex flex-wrap justify-between gap-x-5 gap-y-1 py-3 text-sm"><span><b>Version {v.id}</b>, {v.note}{v.active ? " (in use)" : ""}</span><span className="text-foreground-muted">{stamp(v.at)}, {num(v.scores)} scores kept</span></li>)}</ul> : <p className="mt-3 text-sm">Only the starting weights so far.</p>}
      <h2 className="mt-10 font-display text-2xl">What we don&apos;t calculate</h2>
      <dl className="mt-3 max-w-prose space-y-3 text-sm">{NOT_CALCULATED.map(([a, b]) => <div key={a}><dt className="font-semibold">{a}</dt><dd className="text-foreground-muted">{b}</dd></div>)}</dl>
    </main>
  );
}
