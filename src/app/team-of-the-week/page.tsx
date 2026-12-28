import { ChartPie, LayoutGrid, Star } from "lucide-react";
import Link from "@/components/layout/Link";
import { getTeamOfTheWeek } from "@/lib/prediction/totw";
import { PitchView } from "@/components/totw/PitchView";
import { BarList } from "@/components/charts/BarList";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { POSITION_COLORS, POSITION_ORDER } from "@/components/charts/theme";

/** Kept, and read again from the Fantasy Premier League feed at most once a day. */
export const dynamic = "force-static";
export const revalidate = 86400;

export const metadata = { title: "Team of the Week | Formbook" };

export default async function TeamOfTheWeekPage() {
  const totw = await getTeamOfTheWeek();

  if (!totw) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <h1 className="font-display text-3xl font-bold">Team of the Week</h1>
        <p className="panel mt-6 p-6 text-sm text-foreground-muted">
          There&apos;s no upcoming gameweek to predict right now. Check back closer to the next deadline.
        </p>
      </main>
    );
  }

  const all = [totw.goalkeeper, ...totw.defenders, ...totw.midfielders, ...totw.forwards];

  const playerRows = [...all]
    .sort((a, b) => b.totalPoints - a.totalPoints)
    .map((p) => ({
      label: p.element.web_name,
      sublabel: p.element.id === totw.captain.element.id ? "C" : p.element.id === totw.viceCaptain.element.id ? "V" : p.team.short,
      value: p.totalPoints,
      display: p.totalPoints.toFixed(1),
      color: POSITION_COLORS[p.position],
      href: `/players/${p.element.id}`,
    }));

  // How far each alternative formation trails the one that was picked.
  const bestFormation = Math.max(...totw.formations.map((f) => f.total));
  const formationRows = [...totw.formations]
    .sort((a, b) => b.total - a.total)
    .map((f) => {
      const gap = bestFormation - f.total;
      const picked = f.formation === totw.formation;
      return {
        label: f.formation,
        value: gap,
        display: picked ? `picked, ${f.total.toFixed(1)}` : `−${gap.toFixed(1)} pts`,
        color: picked ? "var(--color-accent)" : "var(--color-draw)",
        emphasis: picked,
        title: `${f.formation}: ${f.total.toFixed(1)} predicted points`,
      };
    });

  // The XI's total, split by where the points are expected to come from.
  const BREAKDOWN_LABELS: Record<string, string> = {
    appearance: "Appearance",
    goals: "Goals",
    assists: "Assists",
    cleanSheet: "Clean sheets",
    goalsConceded: "Goals conceded",
    saves: "Saves",
    defensiveContribution: "Defensive contribution",
    bonus: "Bonus",
    cards: "Cards",
  };
  const breakdownRows = Object.keys(BREAKDOWN_LABELS)
    .map((key) => {
      const value = all.reduce((sum, p) => sum + p.prediction.breakdown[key as keyof typeof p.prediction.breakdown], 0);
      return { label: BREAKDOWN_LABELS[key], value, display: `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}`, color: "var(--color-accent)" };
    })
    .filter((r) => Math.abs(r.value) >= 0.05)
    .sort((a, b) => b.value - a.value);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Team of the Week</h1>
          <p className="mt-1 text-sm text-foreground-muted">
            {totw.gameweek.name}, formation {totw.formation}, picked by predicted points, not opinion.
          </p>
        </div>
        <div className="panel px-4 py-2 text-right">
          <p className="font-mono text-2xl font-bold text-accent">{totw.totalPredictedPoints}</p>
          <p className="text-[0.65rem] text-foreground-muted">Predicted total pts</p>
        </div>
      </div>

      <div className="mt-6">
        <PitchView totw={totw} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ChartPanel icon={Star} title="Predicted points, player by player" subtitle="The XI ranked by the model's expected FPL points. C = captain, V = vice-captain.">
          <ChartLegend items={POSITION_ORDER.map((pos) => ({ name: pos, color: POSITION_COLORS[pos] }))} />
          <BarList rows={playerRows} labelWidth="w-32" />
        </ChartPanel>

        <div className="space-y-6">
          <ChartPanel
            icon={LayoutGrid} title="Why this formation?"
            subtitle="Points each alternative formation would give up against the one picked. The model tries every valid shape."
          >
            <BarList rows={formationRows} labelWidth="w-16" />
          </ChartPanel>
          <ChartPanel icon={ChartPie} title="Where the XI's points come from" subtitle="Predicted total across all eleven players, by scoring category. Red is points expected to be lost.">
            <BarList rows={breakdownRows} labelWidth="w-40" />
          </ChartPanel>
        </div>
      </div>

      <section className="panel mt-6 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-foreground/[0.03] text-left text-xs text-foreground-muted">
            <tr>
              <th className="px-4 py-2.5">Player</th>
              <th className="px-4 py-2.5">Pos</th>
              <th className="px-4 py-2.5">Fixture</th>
              <th className="px-4 py-2.5 text-right">xMin</th>
              <th className="px-4 py-2.5 text-right">xG</th>
              <th className="px-4 py-2.5 text-right">xA</th>
              <th className="px-4 py-2.5 text-right">Pts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-panel-border">
            {all.map((p) => (
              <tr key={p.element.id}>
                <td className="px-4 py-2.5">
                  <Link href={`/players/${p.element.id}`} className="font-medium hover:text-accent">
                    {p.element.web_name}
                  </Link>
                  {p.element.id === totw.captain.element.id && (
                    <span className="ml-2 rounded bg-warning/20 px-1.5 py-0.5 font-mono text-[0.6rem] text-warning">C</span>
                  )}
                  {p.element.id === totw.viceCaptain.element.id && (
                    <span className="ml-2 rounded bg-foreground/10 px-1.5 py-0.5 font-mono text-[0.6rem] text-foreground-muted">V</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-foreground-muted">{p.position}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-foreground-muted">
                  {p.opponent.venue === "H" ? "vs" : "@"} {p.opponent.short}
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">
                  {Math.round(p.prediction.expectedMinutes)}′
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">{p.prediction.expectedGoals.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs">{p.prediction.expectedAssists.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-right font-mono font-bold text-accent">{p.totalPoints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
