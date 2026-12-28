import { Coins, Sparkles, Star, Swords } from "lucide-react";
import Link from "@/components/layout/Link";
import { PlayerSearchBox } from "@/components/players/PlayerSearchBox";
import { BarList } from "@/components/charts/BarList";
import { ChartLegend } from "@/components/charts/ChartLegend";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { POSITION_COLORS, POSITION_ORDER } from "@/components/charts/theme";
import { getTopPredictedPlayers } from "@/lib/prediction/insights";
import type { TotwPlayer } from "@/lib/prediction/totw";

/** Kept, and read again from the Fantasy Premier League feed at most once a day. */
export const dynamic = "force-static";
export const revalidate = 86400;

export const metadata = { title: "Player search | Formbook" };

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
        <h1 className="font-display text-3xl font-bold">Players</h1>
        <p className="mt-2 text-sm text-foreground-muted">
          Find any Premier League player to see their next fixture, predicted scoreline, and projected
          FPL points, built from their own expected goals and assists.
        </p>
        <Link href="/players/compare" className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-flood/60 bg-panel px-5 py-4 transition-transform active:scale-[0.99]">
          <span><span className="block font-display font-bold">Compare players across leagues</span><span className="block text-sm text-foreground-muted">Premier League, La Liga, Serie A, Bundesliga, Ligue 1 and tournaments, side by side.</span></span>
          <span className="btn border-flood bg-flood text-ink"><Swords size={16} aria-hidden="true" />Compare</span>
        </Link>
        <div className="mt-8">
          <PlayerSearchBox autoFocus />
        </div>
      </div>

      {topPoints.length > 0 && (
        <div className="mt-14">
          <h2 className="flex items-center gap-3 font-display text-xl font-semibold"><span className="icon-tile"><Sparkles size={19} aria-hidden="true" /></span>Or start with the model&apos;s picks</h2>
          <p className="mt-1 text-sm text-foreground-muted">Next gameweek&apos;s highest projections. Click any bar to open the player.</p>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <ChartPanel icon={Star} title="Highest predicted points" subtitle="Expected FPL points for the next fixture, across every player.">
              <ChartLegend items={POSITION_ORDER.map((pos) => ({ name: pos, color: POSITION_COLORS[pos] }))} />
              <BarList rows={toRows(topPoints, (p) => p.totalPoints.toFixed(1), (p) => p.totalPoints)} labelWidth="w-44 sm:w-52" />
            </ChartPanel>
            <ChartPanel icon={Coins} title="Best predicted value" subtitle="Expected points per £1m of price, for players likely to play at least 45 minutes.">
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
