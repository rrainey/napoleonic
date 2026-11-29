import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@napoleonic/engine", "@napoleonic/sim"],
};

export default nextConfig;
