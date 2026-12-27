import { Crest, PlayerPhoto } from "@/components/layout/Crest";
import type { Entry } from "@/lib/platform/scoring/data";

export function Face({ e, size }: { e: Pick<Entry, "photo" | "name" | "clubs">; size: number }) {
  if (e.photo) return <PlayerPhoto src={e.photo} name={e.name} size={size} />;
  return <span className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#4a50b5] to-[#23265f]" style={{ width: size, height: size }}><Crest name={e.clubs[0]?.name ?? e.name} src={e.clubs[0]?.crest ?? null} size={Math.round(size * 0.58)} /></span>;
}

/** Above or below the typical player in this position. The mark in the middle is average. */
export function PctBar({ pct, label }: { pct: number | null; label: string }) {
  return (
    <span className="relative block h-2.5 rounded-full bg-background" role="img" aria-label={pct == null ? `${label}: not recorded` : `${label}: better than ${Math.round(pct)}%`}>
      {pct != null && <span className="block h-full rounded-full" style={{ width: `${Math.max(2, pct)}%`, background: pct >= 75 ? "var(--accent)" : pct <= 30 ? "var(--flood)" : "var(--secondary)" }} />}
      <span className="absolute inset-y-0 left-1/2 w-0.5 bg-foreground/50" aria-hidden="true" />
    </span>
  );
}
