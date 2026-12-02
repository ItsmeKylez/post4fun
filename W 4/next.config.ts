import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is disabled: this is an authenticated, per-request dashboard,
  // so almost every route reads cookies/DB at request time.
  cacheComponents: false,
  partialPrefetching: false,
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
