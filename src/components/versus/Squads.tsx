import { Award, Crown, Goal, Users } from "lucide-react";
import { getSquad, type Member, type Squad, type TeamHit } from "@/lib/platform/duel";
import { PlayerPhoto } from "@/components/layout/Crest";
import { fullDate, num } from "@/lib/format";
import { OppositeNumbers } from "./OppositeNumbers";

const top = (l: Member[], f: (p: Member) => number | null) => l.reduce<Member | null>((best, p) => ((f(p) ?? 0) > ((best && f(best)) ?? 0) ? p : best), null);
const WHY: Record<Exclude<Squad["status"], "ok">, string> = { "no-page": "Wikipedia has no page we could match to this club.", "no-squad": "This club's Wikipedia page doesn't list a first-team squad.", unavailable: "Wikipedia didn't answer in time. Reload in a minute to try again." };

export async function Squads({ home, away }: { home: TeamHit; away: TeamHit }) {
  const [h, a] = await Promise.all([getSquad(home.id), getSquad(away.id)]), both = h.members.length > 0 && a.members.length > 0, sides = [[home, h], [away, a]] as const;
  const missing = sides.filter(([, s]) => !s.members.length);
  return (
    <>
      <section className="panel p-5 sm:p-6">
        <h2 className="flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Crown size={19} aria-hidden="true" /></span>Players to know</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {sides.map(([t, s]) => {
            const season = top(s.members, (p) => p.season?.goals ?? null), games = (p: Member) => p.season?.games ?? null, most = Math.max(0, ...s.members.map((p) => games(p) ?? 0));
            // Someone on the fringe isn't a player to know, however long his record.
            const active = s.members.filter((p) => (games(p) ?? 0) >= most / 2 && most > 0);
            const picks = ([["Top scorer this season", Goal, season, season && `${season.season!.goals} league goals`], [`Top scorer in the ${s.europe} this season`, Goal, top(s.members, (p) => p.europe?.goals ?? null), "europe"], ["Most league games this season", Users, top(active, games), "games"], ["Most league goals for the club", Goal, top(active, (p) => p.goals), "goals"], ["Most league games for the club", Users, top(active, (p) => p.apps), "apps"], ["Most international caps", Award, top(active, (p) => p.caps), "caps"]] as const).filter(([, , p]) => p);
            return (
              <div key={t.id}>
                <h3 className="font-display text-lg">{t.name}</h3>
                {picks.length === 0 && <p className="mt-2 text-sm text-foreground-muted">{s.status === "ok" ? "The squad is listed without any records." : WHY[s.status]}</p>}
                <ul className="mt-2">{picks.map(([label, Icon, p, f]) => <li key={label} className="flex items-center gap-3 border-t border-panel-border py-2.5 first:border-0"><PlayerPhoto src={p!.photo} name={p!.name} size={48} /><span className="min-w-0"><span className="block font-semibold">{p!.name}</span><span className="flex items-center gap-1.5 text-xs text-foreground-muted"><Icon size={13} className="shrink-0" aria-hidden="true" />{label}</span></span><span className="ml-auto whitespace-nowrap font-display text-xl">{f === "goals" ? num(p!.goals!) : f === "apps" ? num(p!.apps!) : f === "caps" ? <span title={p!.country ?? undefined}>{p!.caps}</span> : f === "europe" ? p!.europe!.goals : f === "games" ? p!.season!.games : p!.season!.goals}</span></li>)}</ul>
              </div>
            );
          })}
        </div>
      </section>
      <section>
        <h2 className="flex items-center gap-3 font-display text-2xl"><span className="icon-tile"><Users size={19} aria-hidden="true" /></span>Opposite numbers</h2>
        <div className="mt-4">
          {both ? <OppositeNumbers key={`${home.id}-${away.id}`} home={h.members} away={a.members} names={[home.name, away.name]} order="The most used player in each position comes first, going by minutes this season in the Premier League and league games elsewhere. Those games include coming off the bench, because no free source counts starts outside England. Choose Swap to bring in someone else who plays there. Everyone appears once, and it isn't a predicted line-up. Figures only one side has on record are left out." />
            : <p className="panel p-5 text-sm text-foreground-muted">We need both squads to match players up. {missing.map(([t, s]) => `${t.name}: ${s.status === "ok" ? "no players listed." : WHY[s.status]}`).join(" ")}</p>}
        </div>
        <p className="mt-4 max-w-prose text-xs text-foreground-muted">Squads, shirt numbers, positions, caps, and league games and goals come from {sides.filter(([, s]) => s.page).map(([t, s], i) => <span key={t.id}>{i > 0 && " and "}<a className="link" href={`https://en.wikipedia.org/wiki/${encodeURIComponent(s.page!.replace(/ /g, "_"))}`} target="_blank" rel="noreferrer">{s.page}</a></span>)}{sides.every(([, s]) => !s.page) && "Wikipedia"}, written by volunteers and shared under CC BY-SA 4.0{h.fetched && `, read on ${fullDate(h.fetched)}`}. Premier League minutes and goals come from the Fantasy Premier League feed. Wikipedia totals can lag a few days. Select a photo for its photographer and licence.</p>
      </section>
    </>
  );
}
export function SquadsLoading() {
  return <section className="panel p-6" aria-busy="true"><h2 className="font-display text-2xl">Getting both squads</h2><p className="mt-2 text-sm text-foreground-muted">The first time a club is opened, its players are read from Wikipedia. That can take up to a minute; after that it&apos;s instant for a week.</p><div className="mt-4 space-y-2" aria-hidden="true">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-background-elevated motion-reduce:animate-none" />)}</div></section>;
}
