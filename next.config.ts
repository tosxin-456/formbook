import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The packed database, present only in a deployment made with `npm run deploy`.
  outputFileTracingIncludes: { "/**": ["./data/formbook.db.zst"] },
  outputFileTracingExcludes: { "/**": ["./data/*.db", "./data/*.db-*", "./data/*.log"] },
  turbopack: {
    root: __dirname,
  },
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
