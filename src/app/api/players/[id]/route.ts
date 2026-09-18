import { NextResponse } from "next/server";
import { predictPlayerNextFixture, getEngineData, getRecentForm } from "@/lib/prediction/engine";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const elementId = Number(id);
  if (!Number.isFinite(elementId)) {
    return NextResponse.json({ error: "Invalid player id" }, { status: 400 });
  }

  const [prediction, data] = await Promise.all([predictPlayerNextFixture(elementId), getEngineData()]);
  if (!prediction) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const form = getRecentForm(data.matches, prediction.team.name, 6);

  return NextResponse.json({ prediction, recentTeamForm: form });
}
