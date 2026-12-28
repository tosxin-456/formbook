import { NextResponse } from "next/server";
import { kept } from "@/lib/api";
import { findResults } from "@/lib/platform/duel";
import { getDb } from "@/lib/platform/db";

export function GET(request: Request) {
  if (!getDb()) return NextResponse.json({ error: "No results imported yet" }, { status: 503 });
  const p = new URL(request.url).searchParams, get = (k: string) => p.get(k)?.slice(0, 80) || undefined;
  return kept(findResults({ q: get("q"), country: get("country"), comp: get("comp"), season: get("season"), date: get("date"), page: Number(get("page")) || 0 }));
}
