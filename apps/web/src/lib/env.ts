import type { PublicEnv } from "./env.schema";

/** Treats empty strings (common in .env files) as "not set". */
const set = (v: string | undefined) => (v === "" ? undefined : v);

/**
 * Public configuration. Validated with Zod in next.config.ts (see env.schema.ts); this
 * module only applies the same defaults, so no validation code reaches the browser.
 * Each variable is referenced explicitly so Next.js can inline it in client bundles.
 */
export const env: PublicEnv = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  NEXT_PUBLIC_SITE_URL: set(process.env.NEXT_PUBLIC_SITE_URL) ?? "http://localhost:3000",
  NEXT_PUBLIC_APP_NAME: set(process.env.NEXT_PUBLIC_APP_NAME) ?? "Notas Orbi",
  NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true",
  NEXT_PUBLIC_COLLAB_URL: set(process.env.NEXT_PUBLIC_COLLAB_URL) ?? "ws://localhost:1234",
  NEXT_PUBLIC_SENTRY_DSN: set(process.env.NEXT_PUBLIC_SENTRY_DSN),
  NEXT_PUBLIC_POSTHOG_KEY: set(process.env.NEXT_PUBLIC_POSTHOG_KEY),
  NEXT_PUBLIC_POSTHOG_HOST: set(process.env.NEXT_PUBLIC_POSTHOG_HOST) ?? "https://eu.i.posthog.com",
};

export const APP_NAME = env.NEXT_PUBLIC_APP_NAME;
