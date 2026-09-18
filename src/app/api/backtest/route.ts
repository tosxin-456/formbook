import { NextResponse } from "next/server";
import { getBacktestSeasons } from "@/lib/prediction/backtest";

export async function GET() {
  return NextResponse.json({ seasons: getBacktestSeasons() });
}
