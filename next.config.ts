import path from "node:path";
import type { NextConfig } from "next";

// Pin the root so a stray parent lockfile can't nest server.js deep inside .next/standalone.
const projectRoot = path.resolve(__dirname);

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: projectRoot,
  turbopack: { root: projectRoot },
  // Ensure Prisma query engine and native modules are included in trace
  outputFileTracingIncludes: {
    "/": [
      "./node_modules/.prisma/client/**/*",
      // Schema + migrations only: never trace a local dev.db into the bundle.
      "./prisma/schema.prisma",
      "./prisma/migrations/**/*",
    ],
  },
  // Explicitly externalize Prisma to ensure it's not bundled
  serverExternalPackages: ["@prisma/client", "prisma"],
};

export default nextConfig;
