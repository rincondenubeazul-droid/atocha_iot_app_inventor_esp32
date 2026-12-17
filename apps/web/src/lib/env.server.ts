import "server-only";
import { z } from "zod";

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const serverEnvSchema = z.object({
  /** Server-only tasks after an explicit permission check (signing Storage URLs). */
  SUPABASE_SECRET_KEY: optional(z.string().min(20)),
  RESEND_API_KEY: optional(z.string().startsWith("re_")),
  EMAIL_FROM: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().default("Notas Orbi <no-reply@example.com>"),
  ),
  /** Team inbox that receives content reports (Google Play requirement). Optional. */
  SUPPORT_EMAIL: optional(z.email()),
  UPSTASH_REDIS_REST_URL: optional(z.url()),
  UPSTASH_REDIS_REST_TOKEN: optional(z.string().min(1)),
  /** Anthropic API (AI actions and chat). Without it AI is off, unless AI_FAKE is on. */
  ANTHROPIC_API_KEY: optional(z.string().min(20)),
  /** Model per AI feature. */
  AI_MODEL_INLINE: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^claude-[a-z0-9.-]+$/)
      .default("claude-opus-5-5"),
  ),
  AI_MODEL_CHAT: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^claude-[a-z0-9.-]+$/)
      .default("claude-opus-5-5"),
  ),
  /** Voyage AI embeddings for the chat's search. Without it the chat searches by words. */
  VOYAGE_API_KEY: optional(z.string().min(10)),
  AI_EMBEDDING_MODEL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^voyage-[a-z0-9.-]+$/)
      .default("voyage-4"),
  ),
  /**
   * Deterministic fake AI and embeddings for local development and E2E. Ignored
   * in a Vercel production deployment.
   */
  AI_FAKE: z
    .preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).default("false"))
    .transform((v) => v === "true" && process.env.VERCEL_ENV !== "production"),
  /** Stripe (billing). Without the secret key the upgrade buttons are hidden. */
  STRIPE_SECRET_KEY: optional(z.string().regex(/^(sk|rk)_(test|live)_/)),
  STRIPE_WEBHOOK_SECRET: optional(z.string().startsWith("whsec_")),
  /** Recurring per-member prices of the Pro plan (monthly and yearly). */
  STRIPE_PRICE_PRO_MONTHLY: optional(z.string().startsWith("price_")),
  STRIPE_PRICE_PRO_YEARLY: optional(z.string().startsWith("price_")),
  /** Shared secret of the scheduled jobs (Vercel sends it as a Bearer token). */
  CRON_SECRET: optional(z.string().min(16)),
  /** Android app (TWA): package name and SHA-256 certificate fingerprints, comma-separated. */
  ANDROID_PACKAGE_NAME: optional(z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/)),
  ANDROID_SHA256_CERT_FINGERPRINTS: z
    .preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? v : undefined),
      z.string().optional(),
    )
    .transform((v) => (v ? v.split(",").map((item) => item.trim().toUpperCase()) : []))
    .pipe(z.array(z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/))),
});

export const serverEnv = serverEnvSchema.parse(process.env);
