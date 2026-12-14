import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/sentry-options";

// Errors only plus sampled navigation traces; no Session Replay (privacy).
Sentry.init({ ...sentryOptions, tunnel: true });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
