"use client";

import { useState } from "react";
import { ChartLegend, DataTable } from "./ChartLegend";
import { formatTick, niceTicks } from "./theme";
import { useContainerWidth } from "./useContainerWidth";

export interface ColumnSeries {
  name: string;
  color: string;
  values: number[];
}

interface ColumnChartProps {
  categories: string[];
  series: ColumnSeries[];
  height?: number;
  /** Suffix shown after every value and axis tick, e.g. "%" or "×". */
  unit?: string;
  decimals?: number;
  yMin?: number;
  yMax?: number;
  /** A horizontal guide, e.g. the league average or a coin-flip baseline. */
  reference?: { value: number; label: string };
  /** Category whose columns stay bright; the rest recede. */
  highlightIndex?: number;
  showValues?: boolean;
  ariaLabel?: string;
}

const PAD = { left: 38, right: 10, top: 18, bottom: 26 };
const MAX_BAR = 24;
const GAP = 2;

function roundedTop(x: number, y: number, w: number, h: number, r = 4): string {
  const rr = Math.min(r, w / 2, h);
  if (h <= 0) return "";
  return `M${x} ${y + h}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h}Z`;
}

export function ColumnChart({
  categories,
  series,
  height = 220,
  unit = "",
  decimals = 0,
  yMin = 0,
  yMax,
  reference,
  highlightIndex,
  showValues,
  ariaLabel,
}: ColumnChartProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const n = categories.length;
  const format = (v: number) => `${v.toFixed(decimals)}${unit}`;
  const values = series.flatMap((s) => s.values);
  const rawMax = yMax ?? Math.max(...values, reference?.value ?? 0, yMin + 1);
  const ticks = niceTicks(yMin, rawMax, 4);
  const lo = yMin;
  const hi = yMax ?? ticks[ticks.length - 1];

  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / Math.max(n, 1);
  const barW = Math.max(3, Math.min(MAX_BAR, (band * 0.72 - GAP * (series.length - 1)) / series.length));
  const groupW = barW * series.length + GAP * (series.length - 1);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const baseline = y(lo);
  const labelValues = showValues ?? n * series.length <= 12;

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(Math.floor(plotW / 44), 1)));

  return (
    <div>
      {series.length > 1 && <ChartLegend items={series.map((s) => ({ name: s.name, color: s.color }))} />}
      <div ref={ref} className="relative w-full" style={{ minHeight: height }}>
        {width > 0 && (
          <>
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={ariaLabel ?? `Column chart of ${series.map((s) => s.name).join(", ")}`}
              onPointerLeave={() => setHover(null)}
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--panel-border)" strokeWidth={1} />
                  <text x={PAD.left - 8} y={y(t) + 3.5} textAnchor="end" className="fill-foreground-muted font-mono" fontSize={10}>
                    {formatTick(t, ticks)}{unit}
                  </text>
                </g>
              ))}

              {categories.map((c, i) => {
                const cx = PAD.left + band * i + band / 2;
                const dim = highlightIndex != null && highlightIndex !== i;
                return (
                  <g key={`${c}-${i}`} opacity={dim ? 0.5 : 1}>
                    {hover === i && <rect x={cx - band / 2} y={PAD.top} width={band} height={plotH} fill="white" opacity={0.04} />}
                    {series.map((s, k) => {
                      const v = s.values[i];
                      const bx = cx - groupW / 2 + k * (barW + GAP);
                      const by = y(Math.max(v, lo));
                      return (
                        <g key={s.name}>
                          <path d={roundedTop(bx, by, barW, baseline - by)} fill={s.color} />
                          {labelValues && (
                            <text x={bx + barW / 2} y={by - 5} textAnchor="middle" className="fill-foreground-muted font-mono" fontSize={10}>
                              {format(v)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {i % labelEvery === 0 && (
                      <text x={cx} y={height - 8} textAnchor="middle" className="fill-foreground-muted font-mono" fontSize={10}>
                        {c}
                      </text>
                    )}
                    <rect
                      x={cx - band / 2}
                      y={PAD.top}
                      width={band}
                      height={plotH + PAD.bottom}
                      fill="transparent"
                      onPointerEnter={() => setHover(i)}
                      onPointerMove={() => setHover(i)}
                    />
                  </g>
                );
              })}

              <line x1={PAD.left} x2={width - PAD.right} y1={baseline} y2={baseline} stroke="var(--foreground-muted)" strokeWidth={1} opacity={0.5} />

              {reference && (
                <g>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(reference.value)}
                    y2={y(reference.value)}
                    stroke="var(--foreground)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    opacity={0.55}
                  />
                  <text x={width - PAD.right} y={y(reference.value) - 5} textAnchor="end" className="fill-foreground-muted font-mono" fontSize={10}>
                    {reference.label}
                  </text>
                </g>
              )}
            </svg>

            {hover != null && (
              <div
                className="pointer-events-none absolute top-0 z-10 min-w-24 -translate-x-1/2 rounded-md border border-panel-border bg-background-elevated px-2.5 py-1.5 text-xs shadow-lg"
                style={{ left: Math.min(Math.max(PAD.left + band * hover + band / 2, 56), width - 56) }}
              >
                <p className="font-mono text-[0.65rem] text-foreground-muted">{categories[hover]}</p>
                {series.map((s) => (
                  <p key={s.name} className="flex items-center gap-1.5 font-mono font-semibold text-foreground">
                    <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
                    {series.length > 1 && <span className="font-normal text-foreground-muted">{s.name}</span>}
                    {format(s.values[hover])}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <DataTable categories={categories} series={series} format={format} />
    </div>
  );
}
