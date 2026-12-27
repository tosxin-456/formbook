import { getEventMatches } from "@/lib/platform/queries";
import { getDb } from "@/lib/platform/db";
import { ShotMatchList } from "@/components/shots/ShotMatchList";
import { SetupNotice } from "@/components/match/SetupNotice";

export const metadata = { title: "Shot maps | Formbook" };
export const dynamic = "force-dynamic";

export default function ShotsPage() {
  const matches = getEventMatches();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Shot maps</h1>
      <p className="mt-2 max-w-prose text-sm text-foreground-muted">Every shot, where it was taken and how good a chance it was. These are past matches released by StatsBomb, picked by them, so this isn&apos;t a live feed.</p>
      <div className="mt-6">{getDb() && matches.length ? <ShotMatchList matches={matches} /> : <SetupNotice what="shots" />}</div>
      <p className="mt-6 text-sm text-foreground-muted">Data: <a className="link" href="https://statsbomb.com" target="_blank" rel="noopener noreferrer">StatsBomb</a> open data.</p>
    </main>
  );
}
