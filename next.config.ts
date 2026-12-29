import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output is what the Dockerfile ships: server.js plus traced node_modules.
  output: "standalone",
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingRoot: process.cwd(),
  // PGlite loads its wasm and data files from disk at runtime; make sure tracing keeps them.
  outputFileTracingIncludes: { "/**": ["./node_modules/@electric-sql/pglite/dist/**"] },
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};

export default nextConfig;
