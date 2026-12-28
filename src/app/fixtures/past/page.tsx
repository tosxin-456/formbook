import { DuelSearch } from "@/components/match/DuelSearch";
import { ResultsBrowser } from "@/components/match/ResultsBrowser";
import { SetupNotice } from "@/components/match/SetupNotice";
import { WhichMatches } from "@/components/match/WhichMatches";
import { getDb } from "@/lib/platform/db";
import { findResults, getResultFilters } from "@/lib/platform/duel";

export const metadata = { title: "Past matches | Formbook" };
export const dynamic = "force-static";
/** Keeps the date picker's idea of today right. */
export const revalidate = 86400;

export default function PastMatchesPage() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Matches</h1>
      {getDb() ? <>
        <p className="mb-4 mt-2 max-w-prose text-sm text-foreground-muted">Name any two clubs, even from different countries, to see every meeting, how they rate and who faces whom.</p><DuelSearch />
        <WhichMatches past />
        <p className="mt-4 max-w-prose text-sm text-foreground-muted">Results from 1993 for the main European leagues, 2012 for the rest, and the European Cup and Champions League from 1955 to last season. This season&apos;s European ties aren&apos;t in our free source yet. Open a match for its details.</p>
        <div className="mt-6"><ResultsBrowser first={findResults({})} today={today} {...getResultFilters()} /></div>
      </> : <div className="mt-6"><SetupNotice /></div>}
    </main>
  );
}
