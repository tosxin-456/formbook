import Link from "next/link";
import { GitHubStarLink } from "./GitHubStarLink";

const NAV = [
  { href: "/fixtures", label: "Fixtures" },
  { href: "/players", label: "Players" },
  { href: "/team-of-the-week", label: "Team of the Week" },
  { href: "/backtest", label: "Backtest" },
  { href: "/sources", label: "Data & sources" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-panel-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 text-accent">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M3 17L9 11L13 15L21 7M21 7H15M21 7V13"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">
            Formbook
          </span>
        </Link>

        <nav className="hidden items-center gap-1 sm:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-1.5 text-sm text-foreground-muted transition-colors hover:bg-panel hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
          <GitHubStarLink />
        </nav>

        <div className="flex items-center gap-2 sm:hidden">
          <GitHubStarLink />
          <Link
            href="/players"
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Search
          </Link>
        </div>
      </div>
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-panel-border px-4 py-1.5 sm:hidden">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs text-foreground-muted hover:bg-panel hover:text-foreground"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
