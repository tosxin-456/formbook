import Link from "next/link";
import { getReport, getUpcoming } from "@/lib/platform/queries";
import { MatchFinder, type FinderStart } from "@/components/match/MatchFinder";
import { SIGNALS } from "@/components/match/CouponRow";
import { SetupNotice } from "@/components/match/SetupNotice";
import { num, pct } from "@/lib/format";

export const metadata = { title: "Match scanner | Formbook" };
export const dynamic = "force-dynamic";

const CALL = { home: "Home win", away: "Away win", over: "Over 2.5 goals", under: "Under 2.5 goals", btts: "Both teams score" };

export default async function ScannerPage({ searchParams }: { searchParams: Promise<FinderStart> }) {
  const matches = getUpcoming(), report = getReport(), start = await searchParams;
  const signal = start.signal && start.signal in SIGNALS ? start.signal : "home";
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Match scanner</h1>
      <p className="mt-2 max-w-prose text-sm text-foreground-muted">Pick what you&apos;re looking for and see the matches that fit, strongest first. A match needs solid data behind it to be listed as strong, not just a big number.</p>
      <div className="mt-6">{matches?.length ? <MatchFinder matches={matches} start={{ ...start, signal }} scanner /> : <SetupNotice />}</div>
      {report && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-bold">Did calls like these come in?</h2>
          <p className="mt-1 max-w-prose text-sm text-foreground-muted">Each bar was checked on matches since July 2024 that the models never trained on. If a type of call stops clearing its bar, the scanner stops listing it.</p>
          <div className="panel mt-4 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs text-foreground-muted"><tr><th className="px-4 py-2.5 font-semibold">Call</th><th className="px-4 py-2.5 font-semibold">Listed from</th><th className="px-4 py-2.5 text-right font-semibold">Times called</th><th className="px-4 py-2.5 text-right font-semibold">Came in</th><th className="px-4 py-2.5 text-right font-semibold">Cautious estimate</th></tr></thead>
              <tbody>{report.strong.map((s) => <tr key={s.outcome} className="border-t border-panel-border"><td className="px-4 py-2.5 font-semibold">{CALL[s.outcome]}</td><td className="px-4 py-2.5">{pct(s.from)} chance</td><td className="px-4 py-2.5 text-right font-mono">{num(s.n)}</td><td className="px-4 py-2.5 text-right font-mono font-bold">{s.n ? pct(s.hits / s.n) : "None"}</td><td className="px-4 py-2.5 text-right font-mono">{pct(s.low)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-sm"><Link className="link" href="/performance">See the full track record</Link></p>
        </section>
      )}
    </main>
  );
}
