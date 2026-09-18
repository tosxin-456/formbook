import type { TeamOfTheWeek, TotwPlayer } from "@/lib/prediction/totw";

function PlayerChip({ player, badge }: { player: TotwPlayer; badge?: "C" | "V" }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-center backdrop-blur-sm">
        {badge && (
          <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-warning text-[0.65rem] font-bold text-background">
            {badge}
          </span>
        )}
        <p className="text-xs font-semibold text-white sm:text-sm">{player.element.web_name}</p>
        <p className="font-mono text-[0.65rem] text-white/60">
          {player.opponent.venue === "H" ? "vs" : "@"} {player.opponent.short}
        </p>
        <p className="mt-0.5 font-mono text-sm font-bold text-accent-bright">{player.totalPoints}</p>
      </div>
    </div>
  );
}

function Row({ players, captainId, viceId }: { players: TotwPlayer[]; captainId: number; viceId: number }) {
  return (
    <div className="flex flex-wrap justify-center gap-4 sm:gap-8">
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
    <div className="relative overflow-hidden rounded-2xl border border-panel-border">
      <div
        className="flex flex-col justify-between gap-8 px-4 py-10 sm:gap-10 sm:px-8"
        style={{
          background:
            "repeating-linear-gradient(180deg, #0d3b24 0px, #0d3b24 60px, #0f4429 60px, #0f4429 120px)",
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
