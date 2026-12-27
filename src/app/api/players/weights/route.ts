import { NextResponse } from "next/server";
import { openDatabase } from "@/lib/platform/db";
import { permission, startJob } from "@/lib/platform/jobs";
import { saveModel } from "@/lib/platform/scoring/data";
import { checkWeights } from "@/lib/platform/scoring/engine";
import { MODELS, type Weights } from "@/lib/platform/scoring/metrics";

export const dynamic = "force-dynamic";

/** Saves a new version of the weights. Earlier versions, and the scores they gave, stay as they were. */
export async function POST(request: Request) {
  const may = permission(request);
  if (!may.ok) return NextResponse.json({ error: may.reason }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "Cross-site requests aren't allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  const body = await request.json().catch(() => null) as { weights?: unknown; note?: unknown } | null, wrong = checkWeights(body?.weights);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 });
  const given = body!.weights as Weights, clean = Object.fromEntries(MODELS.map((m) => [m.id, given[m.id].map((p) => ({ name: p.name, weight: p.weight, stats: p.stats.map(([id, w]) => [id, w]) }))])) as Weights;
  const db = openDatabase();
  try {
    const id = saveModel(db, clean, typeof body!.note === "string" && body!.note.trim() ? body!.note.trim().slice(0, 120) : "Edited weights");
    const { error } = startJob("scores");
    return NextResponse.json({ id, stored: !error }, { status: 201 });
  } finally { db.close(); }
}
