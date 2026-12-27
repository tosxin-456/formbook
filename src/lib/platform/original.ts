// The app's first Premier League model, scored on the same matches as the new one.
import { backtestSeason } from "../prediction/backtest";
import { getDb } from "./db.ts";
import { score3, type Scores } from "./model/metrics.ts";
import type { P3 } from "./model/learners.ts";

const RENAMED: Record<string, string> = { Spurs: "Tottenham", "Nott'm Forest": "Nottingham Forest", "Man Utd": "Manchester United", "Man City": "Manchester City" };
let cache: { version: string; n: number; original: Scores; platform: Scores } | null = null;

export function againstOriginal(version: string) {
  if (cache?.version === version) return cache;
  const db = getDb();
  if (!db) return null;
  const mine = new Map((db.prepare(`SELECT f.season || '|' || h.display_name || '|' || a.display_name AS k, b.ph, b.pd, b.pa, f.hg, f.ag FROM backtest_predictions b JOIN fixtures f ON f.id = b.fixture_id JOIN teams h ON h.id = f.home_id JOIN teams a ON a.id = f.away_id
    WHERE b.model_version = ? AND f.competition_id = 'ENG1'`).all(version) as { k: string; ph: number; pd: number; pa: number; hg: number; ag: number }[]).map((r) => [r.k, r]));
  const a: P3[] = [], b: P3[] = [], y: number[] = [], n = (t: string) => RENAMED[t] ?? t;
  for (const season of ["2024-25", "2025-26"]) for (const f of Object.values(backtestSeason(season)?.gameweeks ?? {}).flat()) {
    const r = mine.get(`${season}|${n(f.home)}|${n(f.away)}`);
    if (!r || r.hg !== f.actual.hg || r.ag !== f.actual.ag) continue;
    a.push([f.predicted.homeWin, f.predicted.draw, f.predicted.awayWin]); b.push([r.ph, r.pd, r.pa]); y.push(r.hg > r.ag ? 0 : r.hg === r.ag ? 1 : 2);
  }
  return y.length < 100 ? null : (cache = { version, n: y.length, original: score3(a, y), platform: score3(b, y) });
}
