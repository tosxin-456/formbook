import { NextResponse } from "next/server";
import { playerFile, playerFileNames } from "@/lib/platform/scoring/find";

/** Built once: every player with a name starting with these two letters. The browser does the searching. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => playerFileNames().map((letters) => ({ letters }));

export async function GET(_: Request, { params }: { params: Promise<{ letters: string }> }) {
  return NextResponse.json(playerFile((await params).letters));
}
