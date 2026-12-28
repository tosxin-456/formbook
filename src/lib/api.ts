import { NextResponse } from "next/server";

/** An answer that only changes with the data, and the data only changes with a deployment, so the host keeps it until the next one. */
export const kept = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=0, must-revalidate", "Vercel-CDN-Cache-Control": "max-age=31536000" } });
