import { NextResponse } from "next/server";
import { getTeamOfTheWeek } from "@/lib/prediction/totw";

export async function GET() {
  const totw = await getTeamOfTheWeek();
  if (!totw) {
    return NextResponse.json({ error: "No upcoming gameweek to predict" }, { status: 404 });
  }
  return NextResponse.json({ totw });
}
