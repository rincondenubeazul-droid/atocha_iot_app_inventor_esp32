import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/sentry-options";

Sentry.init({
  ...sentryOptions,
  // Forwards the browser's events (same-origin tunnel, so ad blockers and the CSP
  // don't need Sentry's domain).
  integrations: [Sentry.serveTunnelIntegration()],
});
