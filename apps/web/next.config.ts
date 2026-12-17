import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { readPublicEnv } from "./src/lib/env.schema";

// Fails dev, build and start early with a readable message if a public variable is wrong.
readPublicEnv(process.env);

const isDev = process.env.NODE_ENV === "development";

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const supabaseOrigin = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseWs = supabaseOrigin?.replace(/^http/, "ws") ?? null;
const collabOrigin = origin(process.env.NEXT_PUBLIC_COLLAB_URL || "ws://localhost:1234");
const posthogOrigin = origin(process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com");

const list = (...values: (string | null | false | undefined)[]) => values.filter(Boolean).join(" ");

// A deployed Supabase is always https. A local one is plain http: upgrading its requests (signed
// file URLs, auth, realtime) to https would break a production build run against it, as in E2E.
const upgradeInsecureRequests = !isDev && !supabaseOrigin?.startsWith("http:");

/**
 * Static CSP (no nonce): Cache Components prerenders static shells, which cannot
 * carry a per-request nonce. Inline scripts are therefore allowed; everything else
 * is locked down. Reviewed in Phase 7: with `experimental.sri` and no 'unsafe-inline' the
 * inline RSC payload scripts are blocked (they differ per page), so it stays.
 */
const csp = [
  "default-src 'self'",
  `script-src ${list("'self'", "'unsafe-inline'", isDev && "'unsafe-eval'")}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${list("'self'", "data:", "blob:", "https:", supabaseOrigin)}`,
  "font-src 'self' data:",
  // Sentry goes through a same-origin tunnel.
  `connect-src ${list("'self'", supabaseOrigin, supabaseWs, collabOrigin, posthogOrigin)}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action ${list("'self'", supabaseOrigin, "https://accounts.google.com")}`,
  "worker-src 'self' blob:",
  upgradeInsecureRequests && "upgrade-insecure-requests",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev
    ? []
    : [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      ]),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  transpilePackages: ["@repo/shared", "@repo/db", "@repo/editor-schema"],
  experimental: {
    // Page documents are saved through a Server Action (up to 1.5 MiB of JSON).
    serverActions: { bodySizeLimit: "2mb" },
    // Tailwind output is small: inlining it removes the render-blocking stylesheet request.
    inlineCss: true,
    // Integrity hashes on every chunk. They cannot replace 'unsafe-inline': the RSC payload
    // goes in inline scripts that differ per page and prerendered shells cannot carry a nonce.
    sri: { algorithm: "sha256" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/.well-known/assetlinks.json", destination: "/api/android/assetlinks" }];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // The browser must always check for a new service worker.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withSentryConfig(withNextIntl(nextConfig), {
  // Source maps are uploaded only when these are set (CI / Vercel).
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  silent: !process.env.CI,
  telemetry: false,
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});
