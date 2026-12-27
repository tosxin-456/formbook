import { NextResponse } from "next/server";
import { getMeetings, searchTeams, splitPair } from "@/lib/platform/duel";

export const dynamic = "force-dynamic";

/** Teams for a search box. When the text names two teams, the likeliest pairings come back as well. */
export function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.slice(0, 80) ?? "", two = splitPair(q);
  if (!two) return NextResponse.json({ teams: searchTeams(q, 8), pairs: [] });
  const [a, b] = two, pairs = a.slice(0, 2).flatMap((x) => b.slice(0, 3).map((y) => ({ home: x, away: y }))).filter((p) => p.home.id !== p.away.id).slice(0, 5);
  return NextResponse.json({ teams: b.length ? [] : a, pairs: pairs.map((p, i) => ({ ...p, meetings: i < 3 ? getMeetings(p.home.id, p.away.id).length : null })) });
}
