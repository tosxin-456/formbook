import { NextResponse } from "next/server";
import { meetingCounts } from "@/lib/platform/duel";
import { entries } from "@/lib/platform/teamSearch";

/** Built once: how often this club has met each other club. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => entries().map((t) => ({ id: String(t.id) }));

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return NextResponse.json(meetingCounts(Number((await params).id)));
}
