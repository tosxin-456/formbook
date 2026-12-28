import { NextResponse } from "next/server";
import { entries } from "@/lib/platform/teamSearch";

/** Built once: every club with the names people use for it. The browser does the searching. */
export const dynamic = "force-static";
export const GET = () => NextResponse.json(entries());
