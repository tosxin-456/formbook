const DISPLAY_GOALS = 5; // show 0..5 goals each side

export function ScoreMatrix({
  matrix,
  homeShort,
  awayShort,
}: {
  matrix: number[][];
  homeShort: string;
  awayShort: string;
}) {
  let max = 0;
  for (let h = 0; h <= DISPLAY_GOALS; h++) {
    for (let a = 0; a <= DISPLAY_GOALS; a++) {
      max = Math.max(max, matrix[h][a]);
    }
  }

  return (
    <div className="overflow-x-auto">
      <table className="border-collapse font-mono text-xs">
        <thead>
          <tr>
            <th className="p-1 text-foreground-muted">
              {homeShort}\{awayShort}
            </th>
            {Array.from({ length: DISPLAY_GOALS + 1 }, (_, a) => (
              <th key={a} className="p-1 text-foreground-muted">
                {a}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: DISPLAY_GOALS + 1 }, (_, h) => (
            <tr key={h}>
              <th className="p-1 text-foreground-muted">{h}</th>
              {Array.from({ length: DISPLAY_GOALS + 1 }, (_, a) => {
                const p = matrix[h][a];
                const intensity = max > 0 ? p / max : 0;
                return (
                  <td
                    key={a}
                    className="p-1 text-center"
                    style={{
                      background: `rgba(95, 177, 255, ${intensity * 0.92})`,
                      color: intensity > 0.7 ? "var(--ink)" : "var(--foreground)",
                    }}
                    title={`${h}-${a}: ${(p * 100).toFixed(1)}%`}
                  >
                    {(p * 100).toFixed(1)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
