import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@unitracker/shared"],
  reactStrictMode: true,
  // lets `npm run dev:web` reach a locally running API
  async rewrites() {
    const api = process.env.INTERNAL_API_URL || "http://localhost:8000/api/v1";
    return [{ source: "/api/v1/:path*", destination: `${api}/:path*` }];
  },
};

export default nextConfig;
