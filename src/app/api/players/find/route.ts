import { NextResponse } from "next/server";
import { findPlayers } from "@/lib/platform/scoring/find";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  return NextResponse.json(q.length < 2 ? { players: [], total: 0, held: 0 } : findPlayers(q));
}
