import * as Sentry from "@sentry/nextjs";

export async function register() {
  // The app only uses the Node.js runtime (proxy.ts included).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
}

// Errors from Server Components, Route Handlers, Server Actions and the proxy.
export const onRequestError = Sentry.captureRequestError;
