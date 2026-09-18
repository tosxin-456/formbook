"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

interface PlayerResult {
  id: number;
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
  const [results, setResults] = useState<PlayerResult[]>([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.trim().length < 2) {
      setResults([]);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        setResults(data.players ?? []);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  return (
    <div className="w-full">
      <div className="relative">
        <input
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a player — e.g. Haaland, Salah, Palmer…"
          className="w-full rounded-lg border border-panel-border bg-panel px-4 py-3 text-sm outline-none placeholder:text-foreground-muted focus:border-accent"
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
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/5"
              >
                <div>
                  <p className="font-medium">{p.webName}</p>
                  <p className="text-xs text-foreground-muted">
                    {p.position} · {p.team?.short ?? "—"} · £{p.nowCost.toFixed(1)}m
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

      {query.trim().length >= 2 && !loading && results.length === 0 && (
        <p className="mt-3 text-sm text-foreground-muted">No players match &quot;{query}&quot;.</p>
      )}
    </div>
  );
}
