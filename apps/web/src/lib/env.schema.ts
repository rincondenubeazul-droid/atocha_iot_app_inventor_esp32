import { z } from "zod";

/** Treats empty strings (common in .env files) as "not set". */
const blankAsUnset = (v: unknown) => (v === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankAsUnset, schema.optional());

/**
 * Public (NEXT_PUBLIC_*) variables. Next.js inlines them at build time, so they are
 * validated once, when next.config.ts loads (dev, build and start): `lib/env.ts` stays
 * free of Zod, which would otherwise ship to every page.
 */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.preprocess(blankAsUnset, z.url().default("http://localhost:3000")),
  NEXT_PUBLIC_APP_NAME: z.preprocess(blankAsUnset, z.string().max(40).default("Notas Orbi")),
  NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: z
    .preprocess(blankAsUnset, z.enum(["true", "false"]).default("false"))
    .transform((v) => v === "true"),
  /** Collaboration server (Hocuspocus) WebSocket URL. */
  NEXT_PUBLIC_COLLAB_URL: z.preprocess(
    blankAsUnset,
    z.url({ protocol: /^wss?$/ }).default("ws://localhost:1234"),
  ),
  NEXT_PUBLIC_SENTRY_DSN: optional(z.url()),
  NEXT_PUBLIC_POSTHOG_KEY: optional(z.string().min(1)),
  NEXT_PUBLIC_POSTHOG_HOST: z.preprocess(blankAsUnset, z.url().default("https://eu.i.posthog.com")),
});

export type PublicEnv = z.output<typeof publicEnvSchema>;

export function readPublicEnv(source: Record<string, string | undefined>): PublicEnv {
  const parsed = publicEnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid public environment variables:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
