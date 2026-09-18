import type { RecentFormEntry } from "@/lib/prediction/teamStrength";

const COLORS: Record<RecentFormEntry["result"], string> = {
  W: "bg-accent text-background",
  D: "bg-white/15 text-foreground",
  L: "bg-danger/80 text-background",
};

export function FormStrip({ form }: { form: RecentFormEntry[] }) {
  const ordered = [...form].reverse();
  return (
    <div className="flex gap-1">
      {ordered.map((f, i) => (
        <span
          key={i}
          title={`${f.venue === "H" ? "vs" : "@"} ${f.opponent}: ${f.goalsFor}-${f.goalsAgainst}`}
          className={`flex h-5 w-5 items-center justify-center rounded text-[0.6rem] font-bold ${COLORS[f.result]}`}
        >
          {f.result}
        </span>
      ))}
    </div>
  );
}
