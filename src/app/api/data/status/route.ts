import { NextResponse } from "next/server";
import { jobStatus, permission } from "@/lib/platform/jobs";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const may = permission(request), { running, last } = jobStatus();
  // Log output can name files on the server, so it only goes to people allowed to run jobs.
  return NextResponse.json({ running, last: last && !may.ok ? { ...last, tail: "" } : last, allowed: may.ok || !!process.env.ADMIN_TOKEN, reason: may.reason });
}
