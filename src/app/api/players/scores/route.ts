import { NextResponse } from "next/server";
import { kept } from "@/lib/api";
import { compareScores } from "@/lib/platform/scoring/compare";

export function GET(request: Request) {
  const keys = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((k) => /^\d+~[\w-]+~[\d-]+$/.test(k)).slice(0, 4);
  return keys.length ? kept(compareScores(keys)) : NextResponse.json({ error: "No players given" }, { status: 400 });
}
