import type { NextConfig } from "next";

// The microphone and camera are for this page only, and no other site may put the pad in a frame.
const HEADERS = [
  { key: "Permissions-Policy", value: "microphone=(self), camera=(self), geolocation=()" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  headers: async () => [{ source: "/(.*)", headers: HEADERS }],
  // Read from disk by the route, so a clone without the file still builds.
  outputFileTracingIncludes: { "/api/medicines": ["./data/medicines/national.json"] },
  cacheComponents: true,
  partialPrefetching: true,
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
