"use client";

import { useState } from "react";
import type { Report } from "@/lib/platform/model/train";
import { DataTable } from "@/components/charts/ChartLegend";
import { num, pct } from "@/lib/format";

const S = 300, P = 44;
const at = (v: number) => P + v * (S - P - 16), up = (v: number) => S - P - v * (S - P - 16);

/** When the model says 60%, does it happen 60% of the time? Dots on the line mean yes. */
export function Calibration({ report }: { report: Report }) {
  const options = [{ id: "result", label: "Win, draw or loss", bins: report.outcomeBins, error: report.calibrationError }, ...report.markets.map((m) => ({ id: m.id, label: m.label, bins: m.bins, error: m.calibrationError }))];
  const [id, setId] = useState("result"), [hot, setHot] = useState<number | null>(null);
  const o = options.find((x) => x.id === id)!, bins = o.bins.filter((b) => b.n >= 20), b = hot == null ? null : bins[hot];
  return (
    <div>
      <select className="field w-full max-w-xs" aria-label="Prediction type" value={id} onChange={(e) => { setId(e.target.value); setHot(null); }}>{options.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <svg viewBox={`0 0 ${S} ${S}`} className="mt-3 w-full max-w-md" role="img" aria-label={`${o.label}: how often it happened against how often the model said it would`}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t} fontSize="10" fill="var(--foreground-muted)"><line x1={at(0)} x2={at(1)} y1={up(t)} y2={up(t)} stroke="var(--panel-border)" /><text x={P - 6} y={up(t) + 3} textAnchor="end">{pct(t)}</text><text x={at(t)} y={S - P + 15} textAnchor="middle">{pct(t)}</text></g>)}
        <line x1={at(0)} y1={up(0)} x2={at(1)} y2={up(1)} stroke="var(--foreground-muted)" strokeDasharray="4 4" />
        <polyline points={bins.map((x) => `${at(x.said)},${up(x.happened)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {bins.map((x, i) => <g key={i} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}><circle cx={at(x.said)} cy={up(x.happened)} r="14" fill="transparent" /><circle cx={at(x.said)} cy={up(x.happened)} r={hot === i ? 7 : 5} fill="var(--accent)" stroke="var(--panel)" strokeWidth="2" /></g>)}
        <text x={at(0.5)} y={S - 4} fontSize="10" textAnchor="middle" fill="var(--foreground-muted)">Model said</text>
        <text transform={`translate(9 ${up(0.5)}) rotate(-90)`} fontSize="10" textAnchor="middle" fill="var(--foreground-muted)">It happened</text>
      </svg>
      <p className="mt-2 min-h-10 text-sm">{b ? `Said ${pct(b.said)} on average, happened ${pct(b.happened)} of the time, over ${num(b.n)} predictions.` : `Off by ${(o.error * 100).toFixed(1)} points on average. Point at a dot for its numbers.`}</p>
      <DataTable categories={bins.map((x) => `${pct(x.from)} to ${pct(x.to)}`)} series={[{ name: "Said", values: bins.map((x) => x.said * 100) }, { name: "Happened", values: bins.map((x) => x.happened * 100) }, { name: "Predictions", values: bins.map((x) => x.n) }]} format={(v) => num(Math.round(v))} />
    </div>
  );
}
