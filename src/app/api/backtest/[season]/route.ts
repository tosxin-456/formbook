import { NextResponse } from "next/server";
import { backtestSeason } from "@/lib/prediction/backtest";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ season: string }> }
) {
  const { season } = await params;
  const result = backtestSeason(decodeURIComponent(season));
  if (!result) {
    return NextResponse.json({ error: "Unknown season" }, { status: 404 });
  }
  return NextResponse.json(result);
}
