import Link from "@/components/layout/Link";
import { DuelSearch } from "@/components/match/DuelSearch";

export const metadata = { title: "Page not found | Formbook" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl sm:text-4xl">We don&apos;t have that page</h1>
      <p className="mb-5 mt-3 max-w-prose text-foreground-muted">The match, player or pair of clubs in this address isn&apos;t in our data. Search for two different clubs, or start from a list.</p>
      <DuelSearch />
      <p className="mt-5 flex flex-wrap gap-2"><Link className="btn" href="/fixtures">Matches</Link><Link className="btn" href="/players/best">Top by position</Link><Link className="btn" href="/players/rankings">Player rankings</Link></p>
    </main>
  );
}
