import Link from "@/components/layout/Link";
import { PlayerPhoto } from "@/components/layout/Crest";
import type { TeamOfTheWeek, TotwPlayer } from "@/lib/prediction/totw";

function PlayerChip({ player, badge }: { player: TotwPlayer; badge?: "C" | "V" }) {
  return (
    <Link href={`/players/${player.element.id}`} className="group relative flex w-[4.6rem] flex-col items-center text-center sm:w-28">
      {badge && (
        <span className="absolute right-1 top-0 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-flood text-[0.65rem] font-bold text-ink" title={badge === "C" ? "Captain" : "Vice-captain"}>
          {badge}
        </span>
      )}
      <span className="transition-transform group-hover:-translate-y-0.5"><PlayerPhoto code={player.element.code} name={player.element.web_name} size={60} /></span>
      <span className="-mt-1.5 w-full rounded bg-panel ring-1 ring-panel-border px-1.5 py-1 text-foreground shadow">
        <span className="block truncate text-xs font-semibold sm:text-sm">{player.element.web_name}</span>
        <span className="block font-mono text-[0.7rem] text-foreground-muted">{player.opponent.venue === "H" ? "v" : "at"} {player.opponent.short}</span>
        <span className="block font-mono text-sm font-bold text-accent">{player.totalPoints} pts</span>
      </span>
    </Link>
  );
}

function Row({ players, captainId, viceId }: { players: TotwPlayer[]; captainId: number; viceId: number }) {
  return (
    <div className="flex flex-wrap justify-center gap-2 sm:gap-8">
      {players.map((p) => (
        <PlayerChip
          key={p.element.id}
          player={p}
          badge={p.element.id === captainId ? "C" : p.element.id === viceId ? "V" : undefined}
        />
      ))}
    </div>
  );
}

export function PitchView({ totw }: { totw: TeamOfTheWeek }) {
  const captainId = totw.captain.element.id;
  const viceId = totw.viceCaptain.element.id;

  return (
    <div className="relative overflow-hidden rounded-lg border border-panel-border">
      <div
        className="flex flex-col justify-between gap-8 px-2 py-8 sm:gap-10 sm:px-8"
        style={{
          background:
            "repeating-linear-gradient(180deg, #1b1e58 0px, #1b1e58 60px, #212565 60px, #212565 120px)",
        }}
      >
        <Row players={totw.forwards} captainId={captainId} viceId={viceId} />
        <Row players={totw.midfielders} captainId={captainId} viceId={viceId} />
        <Row players={totw.defenders} captainId={captainId} viceId={viceId} />
        <Row players={[totw.goalkeeper]} captainId={captainId} viceId={viceId} />
      </div>
    </div>
  );
}
