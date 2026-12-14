import type { BrowserOptions } from "@sentry/nextjs";
import { env } from "@/lib/env";
import { scrubBreadcrumb, scrubEvent } from "./scrub";

/**
 * Options shared by the browser and server SDKs. Without a DSN Sentry stays off.
 * No PII: no IPs, cookies, request bodies or user emails; tokens in URLs are
 * filtered (see scrub.ts). Error monitoring uses no cookies, so it does not need
 * analytics consent (legitimate interest, documented in the privacy policy).
 */
export const sentryOptions = {
  dsn: env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  // v11 collects most of this by default: opt out explicitly.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ["user-agent"] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
    // Local variables, AI prompts and query data may hold page content or passwords.
    stackFrameVariables: false,
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
  },
  tracesSampleRate: 0.1,
  beforeSend: (event) => scrubEvent(event),
  beforeSendTransaction: (event) => scrubEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
} satisfies BrowserOptions;
