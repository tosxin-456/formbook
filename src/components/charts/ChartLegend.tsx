export interface LegendItem {
  name: string;
  color: string;
  kind?: "swatch" | "line" | "dashed";
}

/** Colour key + name. The name stays in ink; only the small mark carries the series colour. */
export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-muted">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5">
          {item.kind === "line" || item.kind === "dashed" ? (
            <svg width="16" height="8" aria-hidden="true">
              <line
                x1="0"
                x2="16"
                y1="4"
                y2="4"
                stroke={item.color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={item.kind === "dashed" ? "3 3" : undefined}
              />
            </svg>
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: item.color }} aria-hidden="true" />
          )}
          {item.name}
        </li>
      ))}
    </ul>
  );
}

/** Every chart ships a table view so nothing depends on colour or hover. */
export function DataTable({
  categories,
  series,
  format,
}: {
  categories: string[];
  series: { name: string; values: (number | null)[] }[];
  format: (v: number) => string;
}) {
  return (
    <details className="mt-3 text-xs text-foreground-muted">
      <summary className="cursor-pointer select-none hover:text-foreground">Show data</summary>
      <div className="scrollbar-thin mt-2 max-h-48 overflow-auto rounded-md border border-panel-border">
        <table className="w-full text-left font-mono">
          <thead className="sticky top-0 bg-panel">
            <tr>
              <th className="px-2 py-1 font-medium" />
              {series.map((s) => (
                <th key={s.name} className="px-2 py-1 text-right font-medium">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-panel-border">
            {categories.map((c, i) => (
              <tr key={`${c}-${i}`}>
                <td className="px-2 py-1">{c}</td>
                {series.map((s) => (
                  <td key={s.name} className="px-2 py-1 text-right text-foreground">
                    {s.values[i] == null ? "—" : format(s.values[i] as number)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
