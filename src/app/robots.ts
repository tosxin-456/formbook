import type { MetadataRoute } from "next";

/** Keeps crawlers to the main pages. The rest runs to hundreds of thousands of matches and pairings, each worked out on request. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/match/", "/versus/", "/shots/", "/fixtures/", "/compare", "/players/compare", "/players/report/", "/players/rankings/custom", "/players/best/*/*/*"] } };
}
