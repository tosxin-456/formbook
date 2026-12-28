import { getUpcoming } from "@/lib/platform/queries";
import { DuelSearch } from "@/components/match/DuelSearch";
import { MatchFinder } from "@/components/match/MatchFinder";
import { WhichMatches } from "@/components/match/WhichMatches";
import { SetupNotice } from "@/components/match/SetupNotice";
import { getUpcomingFixturePredictions } from "@/lib/prediction/engine";
import { FixtureCard } from "@/components/predictions/FixtureCard";

export const metadata = { title: "Matches | Formbook" };
export const dynamic = "force-static";
/** Drops matches that have started. */
export const revalidate = 86400;

export default async function FixturesPage() {
  const matches = getUpcoming();
  // Without the database the Premier League view still works from the live Fantasy Premier League feed.
  const fallback = matches?.length ? [] : await getUpcomingFixturePredictions(20).catch(() => []);
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Matches</h1>
      {matches && <><p className="mb-4 mt-2 max-w-prose text-sm text-foreground-muted">Name any two clubs, even from different countries, to see every meeting, how they rate and who faces whom.</p><DuelSearch /></>}
      {matches && <WhichMatches />}
      <p className="mt-4 max-w-prose text-sm text-foreground-muted">Every predicted match for the next four weeks. Blue is a home win, grey a draw and amber an away win; the widest part is the likeliest. Times are UK time.</p>
      <div className="mt-6">
        {matches?.length ? <MatchFinder matches={matches} /> : <SetupNotice />}
      </div>
      {fallback.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-bold">Premier League, from the original model</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{fallback.map((f) => <FixtureCard key={f.fixtureId} prediction={f} />)}</div>
        </section>
      )}
    </main>
  );
}
