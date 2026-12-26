import type { NextConfig } from "next";
import { CITY_PATH } from "./src/lib/city-path";
import { SECURITY_HEADERS } from "./src/lib/security";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  basePath: CITY_PATH,
  // No page uses next/image. This closes /_next/image, which would decode pictures for anyone.
  images: { unoptimized: true },
  // `next dev` would write an AGENTS.md telling coding agents to follow whatever its command line prints.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [
    { source: "/:path*", headers: SECURITY_HEADERS },
    // By default browsers ask again for each file whenever a city comes back. These change once in a long while.
    ...["landmarks", "tiles"].map((folder) => ({
      source: `/projects/${folder}/:file`,
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
    })),
  ],
};

export default config;
