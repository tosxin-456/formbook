import type { FixturePrediction } from "@/lib/prediction/engine";
import { BarList, type BarRow } from "@/components/charts/BarList";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { AWAY_COLOR, DRAW_COLOR, HOME_COLOR } from "@/components/charts/theme";

/** Fixtures ranked by how strongly the model favours its top outcome — the safest calls first, the coin-flips last. */
export function FixtureConfidence({ fixtures }: { fixtures: FixturePrediction[] }) {
  const rows: BarRow[] = fixtures
    .map((f) => {
      const { homeWin, draw, awayWin } = f.match;
      const top = Math.max(homeWin, draw, awayWin);
      const outcome = top === homeWin ? "H" : top === awayWin ? "A" : "D";
      const label = outcome === "H" ? `${f.homeTeam.short} win` : outcome === "A" ? `${f.awayTeam.short} win` : "Draw";
      return {
        label: `${f.homeTeam.short} v ${f.awayTeam.short}`,
        sublabel: label,
        value: top,
        display: `${Math.round(top * 100)}%`,
        color: outcome === "H" ? HOME_COLOR : outcome === "A" ? AWAY_COLOR : DRAW_COLOR,
        href: `/fixtures/${f.fixtureId}`,
        title: `${f.homeTeam.name} ${Math.round(homeWin * 100)}% · Draw ${Math.round(draw * 100)}% · ${f.awayTeam.name} ${Math.round(awayWin * 100)}%`,
      };
    })
    .sort((a, b) => b.value - a.value);

  return (
    <div>
      <ChartLegend
        items={[
          { name: "Home win favoured", color: HOME_COLOR },
          { name: "Draw favoured", color: DRAW_COLOR },
          { name: "Away win favoured", color: AWAY_COLOR },
        ]}
      />
      <BarList rows={rows} max={1} labelWidth="w-44 sm:w-52" />
    </div>
  );
}
