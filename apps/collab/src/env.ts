import { z } from "zod";

const csv = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );

const envSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(1234),
  /** Origins allowed to open a WebSocket (e.g. https://app.example.com). Empty = any. */
  COLLAB_ALLOWED_ORIGINS: csv,
  /** Wait after the last change before saving a page, and the longest wait under constant typing. */
  COLLAB_DEBOUNCE_MS: z.coerce.number().int().min(0).default(2000),
  COLLAB_MAX_DEBOUNCE_MS: z.coerce.number().int().min(0).default(10000),
  /** New connections per IP and minute before banning it for a minute (0 = off). */
  COLLAB_CONNECTIONS_PER_MINUTE: z.coerce.number().int().min(0).default(120),
});

export type CollabEnv = z.infer<typeof envSchema>;

/** Reads and validates the server configuration; throws listing the invalid variables. */
export function loadEnv(source: Record<string, string | undefined> = process.env): CollabEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid collaboration server configuration: ${fields}`);
  }
  return parsed.data;
}
