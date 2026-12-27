import { NextResponse } from "next/server";
import { permission, startJob } from "@/lib/platform/jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const may = permission(request);
  if (!may.ok) return NextResponse.json({ error: may.reason }, { status: 403 });
  // Another website could otherwise make a visitor's browser start jobs here.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "Cross-site requests aren't allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  const body = await request.json().catch(() => null) as { command?: unknown; source?: unknown } | null;
  if (typeof body?.command !== "string" || (body.source !== undefined && typeof body.source !== "string")) return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  const { error } = startJob(body.command, body.source as string | undefined);
  return error ? NextResponse.json({ error }, { status: 409 }) : NextResponse.json({ started: true }, { status: 202 });
}
