import Link from "@/components/layout/Link";
import { getCards, type MatchCard } from "@/lib/platform/queries";
import { OutcomeCells, SIGNALS } from "@/components/match/CouponRow";
import { Crest } from "@/components/layout/Crest";
import { confidenceWord, longDay, pct, time } from "@/lib/format";

export const metadata = { title: "Compare matches | Formbook" };
export const dynamic = "force-dynamic";

const ROWS: { label: string; get: (m: MatchCard) => string; rank?: (m: MatchCard) => number }[] = [
  { label: "Favourite's chance", get: (m) => pct(Math.max(...m.p)), rank: (m) => Math.max(...m.p) },
  { label: "Likeliest score", get: (m) => `${m.score[0]}–${m.score[1]} (${pct(m.scoreP)})` },
  { label: "Expected goals", get: (m) => `${m.xg[0].toFixed(2)}–${m.xg[1].toFixed(2)}` },
  { label: "Total goals expected", get: (m) => (m.xg[0] + m.xg[1]).toFixed(2), rank: (m) => m.xg[0] + m.xg[1] },
  { label: "Over 2.5 goals", get: (m) => pct(m.over25), rank: (m) => m.over25 },
  { label: "Both teams score", get: (m) => pct(m.btts), rank: (m) => m.btts },
  { label: "Data confidence", get: (m) => `${confidenceWord(m.confidence)} (${m.confidence}/100)`, rank: (m) => m.confidence },
  { label: "Model disagreement", get: (m) => `${Math.round(m.disagreement * 100)} points` },
  { label: "Bookmakers' average", get: (m) => (m.market ? m.market.map(pct).join(" / ") : "No odds yet") },
];

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const ids = [...new Set(((await searchParams).ids ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 4), cards = getCards(ids);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Compare matches</h1>
      {cards.length < 2 ? (
        <div className="panel mt-6 max-w-xl p-6 text-sm"><p>Tick “Compare” on two to four matches and they&apos;ll line up here side by side.</p><Link href="/fixtures" className="btn btn-solid mt-4">Choose matches</Link></div>
      ) : (
        <div className="panel mt-6 overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: `${9 + cards.length * 13}rem` }}>
            <thead>
              <tr className="align-top">
                <td className="w-36" />
                {cards.map((m) => (
                  <th key={m.id} scope="col" className="p-4 text-left font-normal">
                    <Link href={`/match/${m.id}`} className="block space-y-1.5 font-semibold hover:underline">
                      <span className="flex items-center gap-2"><Crest name={m.home.name} src={m.home.crest} size={22} />{m.home.name}</span>
                      <span className="flex items-center gap-2"><Crest name={m.away.name} src={m.away.crest} size={22} />{m.away.name}</span>
                    </Link>
                    <span className="mt-2 block text-xs text-foreground-muted">{m.compName}<br />{longDay(m.kickoff ?? m.date)}, {time(m.kickoff)}</span>
                    <span className="mt-3 grid grid-cols-3 gap-1"><OutcomeCells m={m} /></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const top = r.rank ? Math.max(...cards.map(r.rank)) : null;
                return <tr key={r.label} className="border-t border-panel-border"><th scope="row" className="px-4 py-3 text-left text-xs font-semibold text-foreground-muted">{r.label}</th>{cards.map((m) => <td key={m.id} className={`px-4 py-3 font-mono ${r.rank && r.rank(m) === top ? "font-bold text-accent" : ""}`}>{r.get(m)}</td>)}</tr>;
              })}
              <tr className="border-t border-panel-border align-top"><th scope="row" className="px-4 py-3 text-left text-xs font-semibold text-foreground-muted">Flags</th>{cards.map((m) => <td key={m.id} className="px-4 py-3">{m.signals.length ? m.signals.map((s) => SIGNALS[s].label).join(", ") : "None"}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
      {cards.length > 1 && <p className="mt-3 text-xs text-foreground-muted">Blue marks the highest figure in a row, which isn&apos;t the same as the best choice. The three bookmaker figures are home, draw and away with the margin removed.</p>}
    </main>
  );
}
