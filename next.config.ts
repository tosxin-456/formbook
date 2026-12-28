import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The packed database, present only in a deployment made with `npm run deploy`.
  outputFileTracingIncludes: { "/**": ["./data/formbook.db.zst"] },
  outputFileTracingExcludes: { "/**": ["./data/*.db", "./data/*.db-*", "./data/*.log"] },
  turbopack: {
    root: __dirname,
  },
  // Saved by the host after the first visit, until the next deployment. Everything else is built ahead of time.
  headers: async () => ["/players/rankings/custom", "/players/compare", "/compare"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=31536000" }] })),
  // Addresses from before each view had its own path.
  redirects: async () => [
    { source: "/versus", has: [{ type: "query", key: "home", value: "(?<home>\\d+)" }, { type: "query", key: "away", value: "(?<away>\\d+)" }], destination: "/versus/:home/:away", permanent: false },
    { source: "/fixtures", has: [{ type: "query", key: "when", value: "past" }], destination: "/fixtures/past", permanent: false },
    { source: "/performance", has: [{ type: "query", key: "comp", value: "(?<comp>\\w+)" }], destination: "/performance/:comp", permanent: false },
    { source: "/players/best", has: [{ type: "query", key: "in", value: "(?<scope>[^/]+)" }, { type: "query", key: "position", value: "(?<spot>\\w+)" }], destination: "/players/best/:scope/:spot", permanent: false },
    ...["in", "list", "position"].map((key) => ({ source: "/players/rankings", has: [{ type: "query" as const, key }], destination: "/players/rankings/custom", permanent: false })),
  ],
  // The first page each build worker makes has to load every list.
  staticPageGenerationTimeout: 300,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "resources.premierleague.com",
      },
    ],
  },
};

export default nextConfig;
