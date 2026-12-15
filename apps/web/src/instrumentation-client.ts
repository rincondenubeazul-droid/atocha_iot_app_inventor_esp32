import { loadSentry } from "@/lib/observability/sentry-client";

type SentryModule = typeof import("@sentry/nextjs");

let sentry: SentryModule | null = null;

if (typeof window !== "undefined") {
  // Deferred so it does not compete with the first paint and hydration.
  const start = () => void loadSentry().then((loaded) => (sentry = loaded));
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 4000 });
  else setTimeout(start, 2000);
}

export function onRouterTransitionStart(
  ...args: Parameters<SentryModule["captureRouterTransitionStart"]>
) {
  sentry?.captureRouterTransitionStart(...args);
}
