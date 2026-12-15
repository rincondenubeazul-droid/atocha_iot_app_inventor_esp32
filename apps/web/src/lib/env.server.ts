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
  UPSTASH_REDIS_REST_URL: optional(z.url()),
  UPSTASH_REDIS_REST_TOKEN: optional(z.string().min(1)),
});

export const serverEnv = serverEnvSchema.parse(process.env);
