import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: __dirname,
  outputFileTracingIncludes: { "/**": ["./data/public/**/*"] },
};

export default nextConfig;
