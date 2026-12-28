import Link from "@/components/layout/Link";
import type { ResultRow as Result } from "@/lib/platform/duel";
import { Crest } from "@/components/layout/Crest";
import { endingText, fullDate } from "@/lib/format";

/** A finished match. The winner is in full colour, the loser is dimmed. */
export function ResultRow({ m, showComp = true }: { m: Result; showComp?: boolean }) {
  const won = m.hg === m.ag ? 0 : m.hg > m.ag ? 1 : 2, end = endingText(m.ending, m.home.name, m.away.name), dim = (side: number) => (won && won !== side ? "text-foreground-muted" : "");
  return (
    <li>
      <Link href={`/match/${m.id}`} className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-1 rounded-2xl border border-panel-border bg-panel px-3 py-3 transition-colors hover:border-accent hover:bg-panel-hover sm:px-4">
        <span className={`flex min-w-0 items-center justify-end gap-2.5 text-right font-semibold ${dim(1)}`}><span className="min-w-0 break-words">{m.home.name}</span><Crest name={m.home.name} src={m.home.crest} size={28} /></span>
        <span className="min-w-16 rounded-lg bg-background-elevated px-2.5 py-1 text-center font-display text-xl">{m.hg}–{m.ag}</span>
        <span className={`flex min-w-0 items-center gap-2.5 font-semibold ${dim(2)}`}><Crest name={m.away.name} src={m.away.crest} size={28} /><span className="min-w-0 break-words">{m.away.name}</span></span>
        <span className="col-span-3 text-center text-xs text-foreground-muted">{fullDate(m.date)}{showComp && `, ${m.compName}`}{m.round && `, ${m.round}`}{end && `. ${end[0].toUpperCase()}${end.slice(1)}`}</span>
      </Link>
    </li>
  );
}
