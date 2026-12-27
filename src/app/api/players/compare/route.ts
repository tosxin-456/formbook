import { NextResponse } from "next/server";
import { comparePlayers, listPlayers, mapPlayers } from "@/lib/platform/players";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const q = new URL(request.url).searchParams, get = (k: string) => q.get(k)?.slice(0, 80) || undefined;
  if (q.has("ids")) return NextResponse.json({ players: comparePlayers((q.get("ids") ?? "").split(",").slice(0, 4)) });
  if (q.has("map")) { const map = mapPlayers({ period: get("period"), league: get("league"), position: get("position"), x: get("x"), y: get("y") }); return map ? NextResponse.json(map) : NextResponse.json({ error: "Nothing to plot" }, { status: 400 }); }
  const list = listPlayers({ period: get("period"), league: get("league"), position: get("position"), q: get("q"), sort: get("sort"), mode: q.get("mode") === "rate" ? "rate" : "total" });
  return list ? NextResponse.json(list) : NextResponse.json({ error: "No player data imported yet" }, { status: 503 });
}
