function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export function OutcomeBar({
  home,
  draw,
  away,
  homeLabel,
  awayLabel,
}: {
  home: number;
  draw: number;
  away: number;
  homeLabel: string;
  awayLabel: string;
}) {
  return (
    <div className="w-full">
      <div className="prob-bar">
        <div style={{ width: pct(home) }} className="bg-home" title={`${homeLabel} win ${pct(home)}`} />
        <div style={{ width: pct(draw) }} className="bg-draw" title={`Draw ${pct(draw)}`} />
        <div style={{ width: pct(away) }} className="bg-away" title={`${awayLabel} win ${pct(away)}`} />
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[0.7rem] text-foreground-muted">
        <span className="text-home">{pct(home)}</span>
        <span>{pct(draw)}</span>
        <span className="text-away">{pct(away)}</span>
      </div>
    </div>
  );
}

export function MiniBar({ value, colorClass = "bg-accent" }: { value: number; colorClass?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/5">
      <div className={`h-full ${colorClass}`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}
