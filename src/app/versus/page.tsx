import Link from "@/components/layout/Link";
import { Crest } from "@/components/layout/Crest";
import { DuelSearch } from "@/components/match/DuelSearch";
import { SetupNotice } from "@/components/match/SetupNotice";
import { versusHref } from "@/lib/paths";
import { getDb } from "@/lib/platform/db";
import { getMeetings, searchTeams } from "@/lib/platform/duel";

export const metadata = { title: "Team v team | Formbook" };
export const dynamic = "force-static";

const CLASSICS = [["Arsenal", "Barcelona"], ["Real Madrid", "Barcelona"], ["Liverpool", "Manchester United"], ["Inter", "AC Milan"], ["Bayern Munich", "Dortmund"], ["Celtic", "Rangers"], ["PSG", "Marseille"], ["Ajax", "Feyenoord"], ["Benfica", "Porto"]];

export default function VersusPage() {
  if (!getDb()) return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><SetupNotice /></main>;
  const ready = CLASSICS.flatMap(([a, b]) => { const h = searchTeams(a, 1)[0], w = searchTeams(b, 1)[0]; return h && w ? [{ h, w, n: getMeetings(h.id, w.id).length }] : []; });
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl sm:text-4xl">Team v team</h1>
      <p className="mb-5 mt-2 max-w-prose text-foreground-muted">Name any two clubs. You get every meeting, how strong each one is now, and each player next to their opposite number.</p>
      <DuelSearch />
      <h2 className="mt-10 font-display text-xl">Or start with a classic</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{ready.map(({ h, w, n }) => <li key={`${h.id}-${w.id}`}><Link href={versusHref(h.id, w.id)} className="panel flex h-full items-center gap-4 p-4 transition-colors hover:border-accent hover:bg-panel-hover"><span className="flex -space-x-3"><Crest name={h.name} src={h.crest} size={46} /><Crest name={w.name} src={w.crest} size={46} /></span><span className="min-w-0"><span className="block font-semibold">{h.name} v {w.name}</span><span className="block text-xs text-foreground-muted">{n} {n === 1 ? "meeting" : "meetings"} on record</span></span></Link></li>)}</ul>
    </main>
  );
}
