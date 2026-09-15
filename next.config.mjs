/** @type {import('next').NextConfig} */
const nextConfig = {
  // Only for the self-hosted Docker image (see Dockerfile, which sets this) — a
  // standalone server.js is fundamentally incompatible with Vercel's per-route
  // serverless functions (it produced a build where every route 404'd, this one
  // included, since Vercel never got its expected function bundle per route).
  output: process.env.DOCKER_BUILD === "true" ? "standalone" : undefined,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Allow both loopback hostnames in dev (localhost ≠ 127.0.0.1 for browsers).
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: {
    instrumentationHook: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.dummyjson.com",
      },
      {
        protocol: "https",
        hostname: "m.media-amazon.com",
      },
      {
        protocol: "https",
        hostname: "**.bigcommerce.com",
      },
      {
        protocol: "https",
        hostname: "**.mybigcommerce.com",
      },
      {
        protocol: "https",
        hostname: "cdn.grofers.com",
      },
      {
        protocol: "https",
        hostname: "**.cloudfront.net",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // microphone allowed for voice chat input
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
