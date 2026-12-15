import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    return [
      {
        source: "/public/quiz/:path*",
        destination: "/quiz/:path*",
      },
    ];
  },
};

export default nextConfig;
