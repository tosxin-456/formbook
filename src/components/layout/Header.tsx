"use client";

import { CalendarDays, ChartLine, Crosshair, Medal, Database, Ellipsis, Radar, Shield, Shirt, Swords, Trophy, UserSearch, X, type LucideIcon } from "lucide-react";
import Link from "@/components/layout/Link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GitHubStarLink } from "./GitHubStarLink";

interface Item { href: string; label: string; short: string; icon: LucideIcon; match: (p: string) => boolean }
const on = (...roots: string[]) => (p: string) => roots.some((r) => p === r || p.startsWith(`${r}/`));
const NAV: Item[] = [
  { href: "/fixtures", label: "Matches", short: "Matches", icon: CalendarDays, match: on("/fixtures", "/match", "/compare") },
  { href: "/versus", label: "Team v team", short: "Versus", icon: Shield, match: on("/versus") },
  { href: "/scanner", label: "Match scanner", short: "Scanner", icon: Radar, match: on("/scanner") },
  { href: "/players/compare", label: "Compare players", short: "Compare", icon: Swords, match: on("/players/compare") },
  { href: "/players/rankings", label: "Player rankings", short: "Rankings", icon: Medal, match: on("/players/rankings", "/players/report", "/players/weights") },
  { href: "/players/best", label: "Top by position", short: "Top", icon: Trophy, match: on("/players/best") },
  { href: "/players", label: "Find a player", short: "Players", icon: UserSearch, match: (p) => on("/players")(p) && !on("/players/compare", "/players/best", "/players/rankings", "/players/report", "/players/weights")(p) },
  { href: "/team-of-the-week", label: "Team of the week", short: "Team", icon: Shirt, match: on("/team-of-the-week") },
  { href: "/shots", label: "Shot maps", short: "Shots", icon: Crosshair, match: on("/shots") },
  { href: "/performance", label: "Track record", short: "Record", icon: ChartLine, match: on("/performance", "/backtest") },
  { href: "/data", label: "Data centre", short: "Data", icon: Database, match: on("/data", "/sources") },
];
const TABS = ["/fixtures", "/versus", "/players/compare", "/players/rankings"].map((h) => NAV.find((n) => n.href === h)!), MORE = NAV.filter((n) => !TABS.includes(n));

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="var(--flood)" /><path d="M9 25V9h15v4.2H14v2.6h8v4.1h-8V25Z" fill="var(--ink)" /><circle cx="23.5" cy="23.5" r="3" fill="var(--ink)" /></svg>
      <span className="font-display text-2xl font-black">Formbook</span>
    </Link>
  );
}

/** A side menu on wide screens; on phones a slim top bar and a tab bar within thumb reach. */
export function Header() {
  const path = usePathname(), [open, setOpen] = useState(false), moreOn = MORE.some((n) => n.match(path));
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const tab = (active: boolean) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-flood" : "text-foreground-muted"}`;
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-night-line bg-night px-3 py-5 lg:flex">
        <div className="px-2"><Logo /></div>
        <nav aria-label="Main" className="mt-7 flex flex-col gap-1">
          {NAV.map((n) => { const a = n.match(path); return (
            <Link key={n.href} href={n.href} aria-current={a ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold transition-colors ${a ? "bg-flood text-ink" : "text-foreground-muted hover:bg-panel-hover hover:text-foreground"}`}><n.icon size={20} strokeWidth={a ? 2.4 : 2} aria-hidden="true" />{n.label}</Link>
          ); })}
        </nav>
        <div className="mt-auto flex px-2"><GitHubStarLink /></div>
      </aside>

      <header className="sticky top-0 z-40 flex items-center border-b border-night-line bg-night px-4 py-2.5 lg:hidden"><Logo /></header>
      {open && (
        <div className="fixed inset-0 z-40 bg-ink/70 lg:hidden" onClick={() => setOpen(false)}>
          <nav id="more" aria-label="More pages" className="absolute inset-x-3 bottom-20 grid grid-cols-2 gap-2 rounded-2xl border border-panel-border bg-panel p-3">
            {MORE.map((n) => <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined} className={`flex min-h-12 items-center gap-2.5 rounded-xl px-3 font-semibold ${n.match(path) ? "bg-flood text-ink" : "bg-background-elevated"}`}><n.icon size={19} aria-hidden="true" />{n.label}</Link>)}
          </nav>
        </div>
      )}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-night-line bg-night pb-[env(safe-area-inset-bottom)] lg:hidden">
        {TABS.map((n) => <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={n.match(path) ? "page" : undefined} className={tab(n.match(path) && !open)}><n.icon size={21} aria-hidden="true" />{n.short}</Link>)}
        <button type="button" className={tab(open || moreOn)} aria-expanded={open} aria-controls="more" onClick={() => setOpen(!open)}>{open ? <X size={21} aria-hidden="true" /> : <Ellipsis size={21} aria-hidden="true" />}More</button>
      </nav>
    </>
  );
}
