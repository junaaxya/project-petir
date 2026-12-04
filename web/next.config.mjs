import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      {
        source: "/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
      {
        // Dev chunk URLs stay stable across edits, so a browser that cached them earlier
        // keeps running old code. Page responses tell it to drop that HTTP cache.
        source: "/((?!_next/).*)",
        headers: [{ key: "Clear-Site-Data", value: '"cache"' }],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/power", destination: "/admin/power", permanent: false },
      { source: "/health", destination: "/admin/health", permanent: false },
      { source: "/quality", destination: "/admin/quality", permanent: false },
      { source: "/pengembang", destination: "/contact", permanent: false },
    ];
  },
  async rewrites() {
    const target = process.env.API_PROXY_TARGET || "http://server:8000";
    return [
      {
        source: "/api/:path*",
        destination: `${target}/api/:path*`,
      },
    ];
  },
  turbopack: {
    root: path.resolve(__dirname, ".."),
  },
};

export default nextConfig;
