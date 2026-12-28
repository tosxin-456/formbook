import { notFound } from "next/navigation";
import { RankingsView } from "@/components/scoring/RankingsView";
import { rankHref, unslug } from "@/lib/paths";
import { EXTRA_BOARDS, getPools } from "@/lib/platform/scoring/data";
import { BOARDS, MODELS } from "@/lib/platform/scoring/metrics";

export const metadata = { title: "Player rankings | Formbook" };
export const dynamic = "force-static";
type Props = { params: Promise<{ view?: string[] }> };

const lists = [...EXTRA_BOARDS, ...BOARDS].map((b) => b.id).filter((id) => id !== "score"), pools = () => ["all", ...getPools().map((p) => p.id)];
/** The lists people open most are ready-made. The older tournaments' are kept once someone has opened them. */
export function generateStaticParams() {
  const path = (q: Record<string, string>) => ({ view: rankHref(q).split("/").slice(3).map(decodeURIComponent) });
  return [{ view: [] as string[] }, ...pools().map((id) => path({ in: id })), ...["all", "fpl"].filter((id) => pools().includes(id)).flatMap((id) => MODELS.map((m) => path({ in: id, position: m.id }))), ...lists.map((list) => path({ in: "all", list }))];
}

export default async function RankingsPage({ params }: Props) {
  const [pool, view, extra] = ((await params).view ?? []).map(unslug), position = MODELS.find((m) => m.id === view)?.id;
  if (extra || (pool && !pools().includes(pool)) || (view && !position && !lists.includes(view))) notFound();
  return <RankingsView q={{ in: pool, position, list: position ? undefined : view }} />;
}
