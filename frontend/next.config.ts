import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only used by `next dev`; set ALLOWED_DEV_ORIGINS in .env to open dev through a tunnel/domain
  allowedDevOrigins: (process.env.ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  devIndicators: false,
};

export default nextConfig;
