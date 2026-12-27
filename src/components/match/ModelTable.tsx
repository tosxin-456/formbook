import type { PredictionDetail } from "@/lib/platform/model/predict";
import type { MatchCard } from "@/lib/platform/queries";
import { pct } from "@/lib/format";

const NAMES = { "dixon-coles": ["Dixon-Coles", "Attack and defence ratings fitted to goals and shots, recent matches first"], elo: ["Elo ratings", "One strength number per club, moved after every result"], logistic: ["Logistic regression", "Weighs every input in a straight line"], forest: ["Random forest", "Averages many decision trees"], boosted: ["Gradient boosting", "Trees that each correct the last one's mistakes"] } as const;

function Bar({ p }: { p: readonly number[] }) {
  return <span className="flex h-7 min-w-52 gap-[2px] overflow-hidden rounded-[3px] font-mono text-xs font-semibold text-ink">{p.map((v, i) => <span key={i} className="flex items-center justify-center" style={{ width: `${v * 100}%`, background: ["var(--home-color)", "var(--draw-color)", "var(--away-color)"][i] }}>{v >= 0.1 ? pct(v) : ""}<span className="sr-only">{["home", "draw", "away"][i]} {pct(v)}</span></span>)}</span>;
}

export function ModelTable({ detail, card }: { detail: PredictionDetail; card: MatchCard }) {
  const total = Object.values(detail.weights).reduce((a, b) => a + b, 0) || 1;
  const rows = (Object.keys(detail.components) as (keyof typeof NAMES)[]).sort((a, b) => detail.weights[b] - detail.weights[a]);
  const d = detail.disagreement;
  return (
    <div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-foreground-muted"><tr><th className="pb-2 font-semibold">Model</th><th className="pb-2 font-semibold">Home, draw, away</th><th className="pb-2 pl-3 text-right font-semibold">Say in result</th></tr></thead>
        <tbody>
          <tr className="border-t border-panel-border"><td className="py-2.5 pr-3 font-bold">Combined</td><td><Bar p={card.p} /></td><td /></tr>
          {rows.map((k) => <tr key={k} className="border-t border-panel-border"><td className="py-2.5 pr-3"><span className="font-semibold">{NAMES[k][0]}</span><span className="hidden text-xs text-foreground-muted sm:block">{NAMES[k][1]}</span></td><td><Bar p={detail.components[k]} /></td><td className="pl-3 text-right font-mono">{detail.weights[k] ? pct(detail.weights[k] / total) : "None"}</td></tr>)}
        </tbody>
      </table>
      <p className="mt-3 text-sm">{d < 0.06 ? "The models broadly agree." : d < 0.13 ? "The models differ a little." : "The models disagree, so read this prediction with care."} The widest gap between any two is {Math.round(d * 100)} percentage points. A model with no say added nothing in testing and is shown only for comparison.</p>
    </div>
  );
}
