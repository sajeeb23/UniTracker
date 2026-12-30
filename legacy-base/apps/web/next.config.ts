import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@unitracker/shared"],
  reactStrictMode: true,
};

export default nextConfig;
