import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the backoffice is fully behind auth and talks to the API through /api/proxy
  poweredByHeader: false,
  // own session cookie names, so the portal on the same host never shares this session
  env: { SESSION_COOKIE_PREFIX: "uni_bo" },
  transpilePackages: ["@uni/shared"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
