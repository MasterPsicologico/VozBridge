import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/translate": ["./app/api/translate/riva-nmt.proto"],
  },
};

export default nextConfig;
