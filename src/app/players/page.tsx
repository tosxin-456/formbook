import { PlayerSearchBox } from "@/components/players/PlayerSearchBox";
import { BarList } from "@/components/charts/BarList";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { POSITION_COLORS, POSITION_ORDER } from "@/components/charts/theme";
import { getTopPredictedPlayers } from "@/lib/prediction/insights";
import type { TotwPlayer } from "@/lib/prediction/totw";

export const metadata = { title: "Player search — Formbook" };

function toRows(players: TotwPlayer[], display: (p: TotwPlayer) => string, value: (p: TotwPlayer) => number) {
  return players.map((p) => ({
    label: p.element.web_name,
    sublabel: `${p.team.short} ${p.opponent.venue === "H" ? "vs" : "@"} ${p.opponent.short}`,
    value: value(p),
    display: display(p),
    color: POSITION_COLORS[p.position],
    href: `/players/${p.element.id}`,
  }));
}

export default async function PlayersPage() {
  const [topPoints, topValue] = await Promise.all([
    getTopPredictedPlayers(10, "points").catch(() => []),
    getTopPredictedPlayers(10, "value").catch(() => []),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-bold">Search a player</h1>
        <p className="mt-2 text-sm text-foreground-muted">
          Find any Premier League player to see their next fixture, predicted scoreline, and projected
          FPL points — built from their own underlying xG and xA.
        </p>
        <div className="mt-8">
          <PlayerSearchBox autoFocus />
        </div>
      </div>

      {topPoints.length > 0 && (
        <div className="mt-14">
          <h2 className="font-display text-xl font-semibold">Or start with the model&apos;s picks</h2>
          <p className="mt-1 text-sm text-foreground-muted">Next gameweek&apos;s highest projections. Click any bar to open the player.</p>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <ChartPanel title="Highest predicted points" subtitle="Expected FPL points for the next fixture, across every player.">
              <ChartLegend items={POSITION_ORDER.map((pos) => ({ name: pos, color: POSITION_COLORS[pos] }))} />
              <BarList rows={toRows(topPoints, (p) => p.totalPoints.toFixed(1), (p) => p.totalPoints)} labelWidth="w-44 sm:w-52" />
            </ChartPanel>
            <ChartPanel title="Best predicted value" subtitle="Expected points per £1m of price — for players likely to play at least 45 minutes.">
              <ChartLegend items={POSITION_ORDER.map((pos) => ({ name: pos, color: POSITION_COLORS[pos] }))} />
              <BarList
                rows={toRows(
                  topValue,
                  (p) => (p.totalPoints / (p.element.now_cost / 10)).toFixed(2),
                  (p) => p.totalPoints / (p.element.now_cost / 10)
                )}
                labelWidth="w-44 sm:w-52"
              />
            </ChartPanel>
          </div>
        </div>
      )}
    </main>
  );
}
