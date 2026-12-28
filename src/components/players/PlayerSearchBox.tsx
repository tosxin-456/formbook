"use client";

import { useEffect, useState } from "react";
import Link from "@/components/layout/Link";
import { Search } from "lucide-react";
import { PlayerPhoto } from "@/components/layout/Crest";

interface PlayerResult {
  id: number;
  code: number;
  webName: string;
  fullName: string;
  team: { id: number; name: string; short: string } | null;
  position: string | undefined;
  nowCost: number;
  totalPoints: number;
  form: string;
}

export function PlayerSearchBox({ autoFocus = false }: { autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  // The last search that finished. Results stay visible while the next one is in flight.
  const [settled, setSettled] = useState<{ query: string; results: PlayerResult[] }>({ query: "", results: [] });

  const searching = query.trim().length >= 2;
  const loading = searching && settled.query !== query;
  const results = searching ? settled.results : [];

  useEffect(() => {
    if (query.trim().length < 2) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      let players: PlayerResult[] = [];
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        players = data.players ?? [];
      } catch {
        // A failed search just shows "no players match".
      }
      if (!cancelled) setSettled({ query, results: players });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="w-full">
      <div className="relative">
        <Search size={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-foreground-muted" />
        <input
          type="search"
          aria-label="Search a player"
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a player, e.g. Haaland or Palmer"
          className="field w-full !pl-12 !text-base"
        />
        {loading && (
          <span className="absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-foreground-muted">
            searching…
          </span>
        )}
      </div>

      {results.length > 0 && (
        <ul className="panel mt-3 divide-y divide-panel-border overflow-hidden">
          {results.map((p) => (
            <li key={p.id}>
              <Link
                href={`/players/${p.id}`}
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-foreground/5"
              >
                <PlayerPhoto code={p.code} name={p.webName} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.webName}</p>
                  <p className="text-xs text-foreground-muted">
                    {[p.position, p.team?.name].filter(Boolean).join(", ")}, £{p.nowCost.toFixed(1)}m
                  </p>
                </div>
                <div className="text-right font-mono text-sm">
                  <p className="font-semibold text-accent">{p.totalPoints} pts</p>
                  <p className="text-xs text-foreground-muted">form {p.form}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {searching && !loading && results.length === 0 && (
        <p className="mt-3 text-sm text-foreground-muted">No players match &quot;{query}&quot;.</p>
      )}
    </div>
  );
}
