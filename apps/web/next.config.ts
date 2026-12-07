import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// The monorepo keeps one .env at the root; load it for the web app too.
const rootEnv = resolve(process.cwd(), "../../.env");
if (existsSync(rootEnv)) loadEnv({ path: rootEnv });

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@estatehub/types"],
  // Only NEXT_PUBLIC_* values are exposed to the browser.
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000",
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "",
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? "",
  },
  poweredByHeader: false,
};

export default nextConfig;
