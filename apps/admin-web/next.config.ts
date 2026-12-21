import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Repository root (apps/admin-web → ../..). npm workspaces hoist dependencies to the root node_modules, and
// Turbopack only resolves files inside its root.
const workspaceRoot = fileURLToPath(new URL("../..", import.meta.url));

// Headers for every response. The Content-Security-Policy for pages is set per request with a nonce in
// src/proxy.ts (ADR-002: stricter than the customer site). Route handlers (/api/*) get a deny-all CSP here.
const baseHeaders = [
  // ADR-002: the admin is never indexed.
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  // camera=(self): the gate scanner (/check-in/<event>) reads QR codes with the phone camera (Phase 8, D26).
  // Same origin only; no frame may use it (frames are refused anyway).
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // Ignored by browsers over plain HTTP (local development).
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Shared packages ship TypeScript source (packages/README.md).
  transpilePackages: ["@lp/api-client", "@lp/contracts", "@lp/utils"],
  experimental: {
    // Media uploads pass through a Server Action to apps/api, whose own limit (MEDIA_MAX_BYTES, default
    // 5 MiB) is the authority. This allows that plus multipart overhead; the API refuses anything larger.
    serverActions: { bodySizeLimit: "6mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: baseHeaders },
      {
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
