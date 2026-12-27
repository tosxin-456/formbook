import type { MatchView } from "@/lib/platform/queries";
import type { Report } from "@/lib/platform/model/train";
import { num, pct, signed } from "@/lib/format";

/** Bookmaker prices next to the model, with what betting on the gap has actually returned. */
export function OddsPanel({ view, report }: { view: MatchView; report: Report | null }) {
  const { odds, card } = view;
  if (!odds) return <p className="text-sm text-foreground-muted">No bookmaker prices are stored for this match yet. Football-Data.co.uk usually publishes them a few days before kickoff.</p>;
  const names = [`${card.home.name} win`, "Draw", `${card.away.name} win`];
  const edge = (ev: number) => (ev <= 0 ? null : ev <= 0.05 ? 0 : ev <= 0.1 ? 1 : ev <= 0.2 ? 2 : 3);
  const evs = card.p.map((p, i) => p * odds.average[i] - 1), top = evs.indexOf(Math.max(...evs)), record = report && edge(evs[top]) != null ? report.value[edge(evs[top])!] : null;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead className="text-left text-xs text-foreground-muted"><tr>{["Result", "Average price", "Best price", "Price implies", "Without margin", "Model", "Gap", "Model's return per £1"].map((h, i) => <th key={h} className={`pb-2 font-semibold ${i ? "pl-3 text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>
            {names.map((n, i) => (
              <tr key={n} className="border-t border-panel-border">
                <td className="py-2.5 font-semibold">{n}</td>
                <td className="pl-3 text-right font-mono">{odds.average[i].toFixed(2)}</td>
                <td className="pl-3 text-right font-mono">{odds.best ? odds.best[i].toFixed(2) : "None"}</td>
                <td className="pl-3 text-right font-mono">{pct(1 / odds.average[i])}</td>
                <td className="pl-3 text-right font-mono">{pct(odds.fair[i])}</td>
                <td className="pl-3 text-right font-mono font-bold">{pct(card.p[i])}</td>
                <td className="pl-3 text-right font-mono">{signed((card.p[i] - odds.fair[i]) * 100)} pts</td>
                <td className="pl-3 text-right font-mono">£{(card.p[i] * odds.average[i]).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-foreground-muted">The bookmakers&apos; margin here is {(odds.margin * 100).toFixed(1)}%. The return column is what the model&apos;s own chances would imply at the average price, which is only as good as the model.{odds.ou && ` Over 2.5 goals: ${pct(odds.ou.fairOver)} by the bookmakers, ${pct(card.over25)} by the model.`}</p>
      {record && (
        <p className="mt-4 rounded-md bg-warning/15 p-3 text-sm"><strong>Treat a gap as a question, not a tip.</strong> In testing, backing every result where the model claimed an edge of {record.edge.toLowerCase()} lost {Math.abs(record.roi * 100).toFixed(1)}p in the pound over {num(record.bets)} bets. Big gaps have usually meant the bookmakers knew something the model didn&apos;t.</p>
      )}
    </div>
  );
}
