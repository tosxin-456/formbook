"use client";

import { useState } from "react";
import { DataTable } from "./ChartLegend";
import { SURFACE, formatTick, niceTicks } from "./theme";
import { useContainerWidth } from "./useContainerWidth";

export interface ScatterPoint {
  id: string | number;
  label: string;
  x: number;
  y: number;
}

interface ScatterChartProps {
  points: ScatterPoint[];
  xTitle: string;
  yTitle: string;
  /** Flip the y-axis so "better" is always up (used for goals conceded, where lower is better). */
  invertY?: boolean;
  /** Draws crosshair guides at this value on both axes, e.g. 1.00 = league average. */
  guide?: number;
  color?: string;
  height?: number;
  /** Short axis names used in the hover tooltip, e.g. "Scores" / "concedes". */
  xShort?: string;
  yShort?: string;
  unit?: string;
  ariaLabel?: string;
}

const PAD = { left: 44, right: 14, top: 12, bottom: 38 };

export function ScatterChart({
  points,
  xTitle,
  yTitle,
  invertY = false,
  guide,
  color = "#38bdf8",
  height = 320,
  xShort,
  yShort,
  unit = "",
  ariaLabel,
}: ScatterChartProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xPad = (Math.max(...xs) - Math.min(...xs)) * 0.08 || 0.1;
  const yPad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 0.1;
  // Ratios can't go below zero, so don't let the padding pull an axis into negative territory.
  const floor = (min: number, pad: number) => (min >= 0 ? Math.max(0, min - pad) : min - pad);
  const xTicks = niceTicks(floor(Math.min(...xs), xPad), Math.max(...xs) + xPad, 4);
  const yTicks = niceTicks(floor(Math.min(...ys), yPad), Math.max(...ys) + yPad, 4);
  const xLo = xTicks[0];
  const xHi = xTicks[xTicks.length - 1];
  const yLo = yTicks[0];
  const yHi = yTicks[yTicks.length - 1];

  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = height - PAD.top - PAD.bottom;
  const px = (v: number) => PAD.left + ((v - xLo) / (xHi - xLo || 1)) * plotW;
  const py = (v: number) => {
    const t = (v - yLo) / (yHi - yLo || 1);
    return PAD.top + (invertY ? t : 1 - t) * plotH;
  };

  // Label greedily, strongest-to-weakest by distance from the guide, skipping any label that would overlap one already placed.
  const placed: { x: number; y: number }[] = [];
  const labelled = new Set<number>();
  const order = points
    .map((p, i) => ({ i, d: Math.hypot(px(p.x) - px(guide ?? p.x), py(p.y) - py(guide ?? p.y)) }))
    .sort((a, b) => b.d - a.d);
  for (const { i } of order) {
    const cx = px(points[i].x);
    const cy = py(points[i].y);
    if (placed.every((q) => Math.abs(q.x - cx) > 30 || Math.abs(q.y - cy) > 13)) {
      placed.push({ x: cx, y: cy });
      labelled.add(i);
    }
  }

  const fmt = (v: number) => v.toFixed(2);
  const hovered = hover != null ? points[hover] : null;

  return (
    <div>
      <div ref={ref} className="relative w-full" style={{ minHeight: height }}>
        {width > 0 && (
          <>
            <svg width={width} height={height} role="img" aria-label={ariaLabel ?? `Scatter plot of ${yTitle} against ${xTitle}`} onPointerLeave={() => setHover(null)}>
              {yTicks.map((t) => (
                <g key={`y${t}`}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={py(t)} y2={py(t)} stroke="var(--panel-border)" strokeWidth={1} />
                  <text x={PAD.left - 8} y={py(t) + 3.5} textAnchor="end" className="fill-foreground-muted font-mono" fontSize={10}>
                    {formatTick(t, yTicks)}
                  </text>
                </g>
              ))}
              {xTicks.map((t) => (
                <g key={`x${t}`}>
                  <line x1={px(t)} x2={px(t)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--panel-border)" strokeWidth={1} />
                  <text x={px(t)} y={PAD.top + plotH + 14} textAnchor="middle" className="fill-foreground-muted font-mono" fontSize={10}>
                    {formatTick(t, xTicks)}
                  </text>
                </g>
              ))}

              {guide != null && guide > xLo && guide < xHi && (
                <line x1={px(guide)} x2={px(guide)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="4 4" opacity={0.4} />
              )}
              {guide != null && guide > yLo && guide < yHi && (
                <line x1={PAD.left} x2={width - PAD.right} y1={py(guide)} y2={py(guide)} stroke="var(--foreground)" strokeWidth={1} strokeDasharray="4 4" opacity={0.4} />
              )}

              <text x={PAD.left + plotW / 2} y={height - 4} textAnchor="middle" className="fill-foreground-muted" fontSize={11}>
                {xTitle}
              </text>
              <text transform={`translate(11 ${PAD.top + plotH / 2}) rotate(-90)`} textAnchor="middle" className="fill-foreground-muted" fontSize={11}>
                {yTitle}
              </text>

              {points.map((p, i) => (
                <g key={p.id}>
                  <circle cx={px(p.x)} cy={py(p.y)} r={hover === i ? 6 : 5} fill={color} stroke={SURFACE} strokeWidth={2} />
                  {labelled.has(i) && (
                    <text x={px(p.x) + 9} y={py(p.y) + 3.5} className="fill-foreground font-mono" fontSize={10}>
                      {p.label}
                    </text>
                  )}
                  <circle cx={px(p.x)} cy={py(p.y)} r={14} fill="transparent" onPointerEnter={() => setHover(i)} onPointerMove={() => setHover(i)} />
                </g>
              ))}
            </svg>

            {hovered && (
              <div
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-panel-border bg-background-elevated px-2.5 py-1.5 text-xs shadow-lg"
                style={{ left: Math.min(Math.max(px(hovered.x), 70), width - 70), top: Math.max(py(hovered.y) - 12, 40) }}
              >
                <p className="font-display font-semibold text-foreground">{hovered.label}</p>
                <p className="font-mono text-[0.65rem] text-foreground-muted">
                  {`${xShort ?? xTitle}: ${fmt(hovered.x)}${unit} · ${yShort ?? yTitle}: ${fmt(hovered.y)}${unit}`}
                </p>
              </div>
            )}
          </>
        )}
      </div>
      <DataTable
        categories={points.map((p) => p.label)}
        series={[
          { name: xTitle, values: points.map((p) => p.x) },
          { name: yTitle, values: points.map((p) => p.y) },
        ]}
        format={fmt}
      />
    </div>
  );
}
