import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingRoot: process.cwd(),
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};

export default nextConfig;
