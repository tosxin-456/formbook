"use client";

import { useState } from "react";
import { ChartLegend, DataTable, type LegendItem } from "./ChartLegend";
import { SURFACE, formatTick, niceTicks } from "./theme";
import { useContainerWidth } from "./useContainerWidth";

export interface TrendSeries {
  name: string;
  color: string;
  /** One value per label; `null` leaves a gap. */
  values: (number | null)[];
}

interface TrendChartProps {
  labels: string[];
  series: TrendSeries[];
  /** Index of the first model-predicted point. Everything from here on is drawn dashed with a hollow marker. */
  projectedFrom?: number;
  height?: number;
  decimals?: number;
  suffix?: string;
  yMin?: number;
  yMax?: number;
  ariaLabel?: string;
}

const PAD = { left: 34, right: 16, top: 14, bottom: 24 };

function pathThrough(points: ({ x: number; y: number } | null)[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
    pen = true;
  }
  return d.trim();
}

export function TrendChart({
  labels,
  series,
  projectedFrom,
  height = 220,
  decimals = 0,
  suffix = "",
  yMin,
  yMax,
  ariaLabel,
}: TrendChartProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const n = labels.length;
  const fmt = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(decimals)}${suffix}`;

  if (n === 0) {
    return <p className="text-sm text-foreground-muted">Not enough matches played yet.</p>;
  }

  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const rawMin = yMin ?? Math.min(0, ...all);
  const rawMax = yMax ?? Math.max(...all, rawMin + 1);
  const ticks = niceTicks(rawMin, rawMax, 4);
  const lo = yMin ?? ticks[0];
  const hi = yMax ?? ticks[ticks.length - 1];

  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (i: number) => (n === 1 ? PAD.left + plotW / 2 : PAD.left + (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  const hasProjection = projectedFrom != null && projectedFrom < n;
  const lastActual = hasProjection ? (projectedFrom as number) - 1 : n - 1;

  const legend: LegendItem[] = [];
  if (series.length > 1) series.forEach((s) => legend.push({ name: s.name, color: s.color, kind: "line" }));
  if (hasProjection) legend.push({ name: "Model prediction", color: "#94a3b8", kind: "dashed" });

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(Math.floor(plotW / 48), 1)));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const idx = n === 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, idx)));
  };

  return (
    <div>
      {legend.length > 0 && <ChartLegend items={legend} />}
      <div ref={ref} className="relative w-full" style={{ minHeight: height }}>
        {width > 0 && (
          <>
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={ariaLabel ?? `Line chart of ${series.map((s) => s.name).join(", ")}`}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              className="touch-pan-y"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--panel-border)" strokeWidth={1} />
                  <text x={PAD.left - 8} y={y(t) + 3.5} textAnchor="end" className="fill-foreground-muted font-mono" fontSize={10}>
                    {formatTick(t, ticks)}
                  </text>
                </g>
              ))}

              {series.length === 1 &&
                (() => {
                  const s = series[0];
                  const pts = s.values.slice(0, lastActual + 1).map((v, i) => (v == null ? null : { x: x(i), y: y(v) }));
                  const valid = pts.filter((p): p is { x: number; y: number } => p != null);
                  if (valid.length < 2) return null;
                  const base = y(Math.max(lo, 0));
                  const d = `${pathThrough(pts)} L${valid[valid.length - 1].x.toFixed(1)} ${base} L${valid[0].x.toFixed(1)} ${base} Z`;
                  return <path d={d} fill={s.color} fillOpacity={0.1} stroke="none" />;
                })()}

              {hover != null && (
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--foreground-muted)" strokeWidth={1} opacity={0.5} />
              )}

              {series.map((s) => {
                const actual = s.values.slice(0, lastActual + 1).map((v, i) => (v == null ? null : { x: x(i), y: y(v) }));
                const lastIdx = [...actual].map((p, i) => (p ? i : -1)).filter((i) => i >= 0).pop();
                const projected: ({ x: number; y: number } | null)[] = [];
                if (hasProjection && lastIdx != null) {
                  projected.push(actual[lastIdx]);
                  for (let i = projectedFrom as number; i < n; i++) {
                    const v = s.values[i];
                    projected.push(v == null ? null : { x: x(i), y: y(v) });
                  }
                }
                return (
                  <g key={s.name}>
                    <path d={pathThrough(actual)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    {projected.length > 1 && (
                      <path d={pathThrough(projected)} fill="none" stroke={s.color} strokeWidth={2} strokeLinecap="round" strokeDasharray="4 4" />
                    )}
                    {lastIdx != null && actual[lastIdx] && (
                      <circle cx={actual[lastIdx]!.x} cy={actual[lastIdx]!.y} r={4} fill={s.color} stroke={SURFACE} strokeWidth={2} />
                    )}
                    {hasProjection &&
                      s.values.slice(projectedFrom).map((v, k) => {
                        if (v == null) return null;
                        const i = (projectedFrom as number) + k;
                        const anchorEnd = x(i) > width - 44;
                        return (
                          <g key={i}>
                            <circle cx={x(i)} cy={y(v)} r={5} fill={SURFACE} stroke={s.color} strokeWidth={2} />
                            {series.length === 1 && (
                              <text
                                x={x(i)}
                                y={y(v) - 11}
                                textAnchor={anchorEnd ? "end" : "middle"}
                                className="fill-foreground font-mono"
                                fontSize={11}
                                fontWeight={600}
                              >
                                {fmt(v)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    {hover != null && s.values[hover] != null && (
                      <circle cx={x(hover)} cy={y(s.values[hover] as number)} r={5} fill={s.color} stroke={SURFACE} strokeWidth={2} />
                    )}
                  </g>
                );
              })}

              {labels.map((l, i) => {
                const isLast = i === n - 1;
                const show = i % labelEvery === 0 ? isLast || n - 1 - i >= labelEvery * 0.6 : isLast;
                if (!show) return null;
                return (
                  <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-foreground-muted font-mono" fontSize={10}>
                    {l}
                  </text>
                );
              })}
            </svg>

            {hover != null && (
              <div
                className="pointer-events-none absolute top-0 z-10 min-w-24 -translate-x-1/2 rounded-md border border-panel-border bg-background-elevated px-2.5 py-1.5 text-xs shadow-lg"
                style={{ left: Math.min(Math.max(x(hover), 56), width - 56) }}
              >
                <p className="font-mono text-[0.65rem] text-foreground-muted">
                  {labels[hover]}
                  {hasProjection && hover >= (projectedFrom as number) ? " · predicted" : ""}
                </p>
                {series.map((s) =>
                  s.values[hover] == null ? null : (
                    <p key={s.name} className="flex items-center gap-1.5 font-mono font-semibold text-foreground">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                      {series.length > 1 && <span className="font-normal text-foreground-muted">{s.name}</span>}
                      {fmt(s.values[hover] as number)}
                    </p>
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>
      <DataTable categories={labels} series={series} format={fmt} />
    </div>
  );
}
