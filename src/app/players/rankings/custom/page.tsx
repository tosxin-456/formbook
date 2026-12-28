import { RankingsView, type Q } from "@/components/scoring/RankingsView";

export const metadata = { title: "Player rankings | Formbook", robots: { index: false } };

/** Any mix of filters. Worked out on request, then kept by the host (next.config.ts). */
export default async function CustomRankingsPage({ searchParams }: { searchParams: Promise<Q> }) {
  return <RankingsView q={await searchParams} />;
}
