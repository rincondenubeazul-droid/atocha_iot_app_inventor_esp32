import { env } from "@/lib/env";

type SentryModule = typeof import("@sentry/nextjs");

let loading: Promise<SentryModule | null> | undefined;

/**
 * Loads and starts the browser SDK on demand, outside the critical path: it is the largest
 * client dependency and the landing does not need it to paint. Without a DSN nothing is
 * downloaded. Errors thrown before it finishes loading are not reported (accepted trade-off).
 */
export function loadSentry(): Promise<SentryModule | null> {
  if (!env.NEXT_PUBLIC_SENTRY_DSN) return Promise.resolve(null);
  loading ??= Promise.all([import("@sentry/nextjs"), import("./sentry-options")]).then(
    ([sentry, { sentryOptions }]) => {
      // Errors only plus sampled navigation traces; no Session Replay (privacy).
      sentry.init({ ...sentryOptions, tunnel: true });
      return sentry;
    },
  );
  return loading;
}

export function captureClientException(error: unknown) {
  void loadSentry().then((sentry) => sentry?.captureException(error));
}
