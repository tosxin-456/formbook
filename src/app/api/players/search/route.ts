import { NextResponse } from "next/server";
import { searchPlayers, getEngineData } from "@/lib/prediction/engine";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  const [results, data] = await Promise.all([searchPlayers(q), getEngineData()]);

  const players = results.map((e) => {
    const team = data.teamById.get(e.team);
    const position = data.elementTypeById.get(e.element_type);
    return {
      id: e.id,
      code: e.code,
      webName: e.web_name,
      fullName: `${e.first_name} ${e.second_name}`,
      team: team ? { id: team.id, name: team.name, short: team.short_name } : null,
      position,
      nowCost: e.now_cost / 10,
      totalPoints: e.total_points,
      form: e.form,
      photo: e.photo,
    };
  });

  return NextResponse.json({ players });
}
