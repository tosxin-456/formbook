import { CalendarDays, History } from "lucide-react";
import Link from "next/link";
import { getUpcoming } from "@/lib/platform/queries";
import { findResults, getResultFilters } from "@/lib/platform/duel";
import { DuelSearch } from "@/components/match/DuelSearch";
import { MatchFinder, type FinderStart } from "@/components/match/MatchFinder";
import { ResultsBrowser } from "@/components/match/ResultsBrowser";
import { SetupNotice } from "@/components/match/SetupNotice";
import { getUpcomingFixturePredictions } from "@/lib/prediction/engine";
import { FixtureCard } from "@/components/predictions/FixtureCard";

export const metadata = { title: "Matches | Formbook" };
export const dynamic = "force-dynamic";

export default async function FixturesPage({ searchParams }: { searchParams: Promise<FinderStart & { when?: string; season?: string }> }) {
  const { when, ...start } = await searchParams, matches = getUpcoming(), past = when === "past" && matches != null;
  // Without the database the Premier League view still works from the live Fantasy Premier League feed.
  const fallback = matches?.length || past ? [] : await getUpcomingFixturePredictions(20).catch(() => []);
  const filter = { q: start.q, country: start.country, comp: start.comp, season: start.season, date: past ? start.date : undefined }, today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Matches</h1>
      {matches && <><p className="mb-4 mt-2 max-w-prose text-sm text-foreground-muted">Name any two clubs, even from different countries, to see every meeting, how they rate and who faces whom.</p><DuelSearch /></>}
      {matches && (
        <nav aria-label="Which matches" className="mt-8 flex gap-2">
          <Link href="/fixtures" className={`btn ${past ? "" : "btn-solid"}`} aria-current={past ? undefined : "page"}><CalendarDays size={17} aria-hidden="true" />Coming up</Link>
          <Link href="/fixtures?when=past" className={`btn ${past ? "btn-solid" : ""}`} aria-current={past ? "page" : undefined}><History size={17} aria-hidden="true" />Past matches</Link>
        </nav>
      )}
      <p className="mt-4 max-w-prose text-sm text-foreground-muted">{past ? "Results from 1993 for the main European leagues, 2012 for the rest, and the European Cup and Champions League from 1955 to last season. This season's European ties aren't in our free source yet. Open a match for its details." : "Every predicted match for the next four weeks. Blue is a home win, grey a draw and amber an away win; the widest part is the likeliest. Times are UK time."}</p>
      <div className="mt-6">
        {past ? <ResultsBrowser first={findResults(filter)} start={filter} today={today} {...getResultFilters()} /> : matches?.length ? <MatchFinder matches={matches} start={start} /> : <SetupNotice />}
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
