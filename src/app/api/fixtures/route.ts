import { NextResponse } from "next/server";
import { getUpcomingFixturePredictions } from "@/lib/prediction/engine";

export async function GET() {
  const predictions = await getUpcomingFixturePredictions(20);
  return NextResponse.json({ fixtures: predictions });
}
