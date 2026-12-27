import { comparePlayers, listPlayers, mapPlayers, matchUps, type PlayerFilter } from "@/lib/platform/players";
import { PlayerCompare } from "@/components/players/PlayerCompare";
import { SetupNotice } from "@/components/match/SetupNotice";

export const metadata = { title: "Compare players | Formbook" };
export const dynamic = "force-dynamic";

export default async function ComparePlayersPage({ searchParams }: { searchParams: Promise<PlayerFilter & { ids?: string }> }) {
  const p = await searchParams, filter: PlayerFilter = { period: p.period, league: p.league, position: p.position, q: p.q, sort: p.sort, mode: p.mode === "rate" ? "rate" : "total" };
  const list = listPlayers(filter), picked = comparePlayers((p.ids ?? "").split(",").filter(Boolean).slice(0, 4));
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-4xl font-black">Compare players</h1>
      <p className="mt-2 max-w-prose text-foreground-muted">Any league, any season we have. Pick two to four and see who does what better.</p>
      <div className="mt-6">
        {list ? <PlayerCompare list={list} filter={{ ...filter, period: list.period }} picked={picked} ready={matchUps()} map={mapPlayers({ period: picked[0]?.period ?? list.period, x: "xg", y: "goals" })!} /> : <SetupNotice what="players" />}
      </div>
    </main>
  );
}
