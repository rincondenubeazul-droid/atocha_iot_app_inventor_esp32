import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { headers } from "next/headers";
import { serverEnv } from "@/lib/env.server";

type Window = `${number} ${"s" | "m" | "h"}`;

const POLICIES = {
  signIn: { limit: 10, window: "5 m" },
  signUp: { limit: 10, window: "1 h" },
  passwordEmail: { limit: 5, window: "15 m" },
  invite: { limit: 30, window: "1 h" },
  mutation: { limit: 120, window: "1 m" },
  search: { limit: 60, window: "1 m" },
  upload: { limit: 60, window: "1 h" },
  share: { limit: 60, window: "1 h" },
  comment: { limit: 60, window: "1 m" },
  ai: { limit: 20, window: "1 m" },
  export: { limit: 5, window: "1 h" },
  deleteAccount: { limit: 5, window: "1 h" },
  report: { limit: 10, window: "1 h" },
} as const satisfies Record<string, { limit: number; window: Window }>;

export type RateLimitPolicy = keyof typeof POLICIES;

const redis =
  serverEnv.UPSTASH_REDIS_REST_URL && serverEnv.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: serverEnv.UPSTASH_REDIS_REST_URL,
        token: serverEnv.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

const limiters = new Map<RateLimitPolicy, Ratelimit>();

function upstashLimiter(policy: RateLimitPolicy): Ratelimit {
  let limiter = limiters.get(policy);
  if (!limiter) {
    const { limit, window } = POLICIES[policy];
    limiter = new Ratelimit({
      redis: redis!,
      limiter: Ratelimit.slidingWindow(limit, window),
      prefix: `rl:${policy}`,
    });
    limiters.set(policy, limiter);
  }
  return limiter;
}

// Development fallback (single process). Production must configure Upstash.
const memory = new Map<string, number[]>();
function windowMs(window: Window): number {
  const [amount, unit] = window.split(" ") as [string, "s" | "m" | "h"];
  return Number(amount) * { s: 1_000, m: 60_000, h: 3_600_000 }[unit];
}
function memoryLimit(policy: RateLimitPolicy, key: string): boolean {
  const { limit, window } = POLICIES[policy];
  const now = Date.now();
  const since = now - windowMs(window);
  const hits = (memory.get(`${policy}:${key}`) ?? []).filter((t) => t > since);
  if (hits.length >= limit) {
    memory.set(`${policy}:${key}`, hits);
    return false;
  }
  hits.push(now);
  memory.set(`${policy}:${key}`, hits);
  return true;
}

/** Client IP as seen by the platform proxy (Vercel sets x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Returns true when the action may proceed. */
export async function rateLimit(policy: RateLimitPolicy, key: string): Promise<boolean> {
  if (process.env.RATE_LIMIT_DISABLED === "true" && process.env.NODE_ENV !== "production")
    return true;
  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[ratelimit] Upstash is not configured: using the in-memory limiter.");
    }
    return memoryLimit(policy, key);
  }
  try {
    const { success } = await upstashLimiter(policy).limit(key);
    return success;
  } catch (error) {
    // Fail open: an unavailable limiter must not take the product down.
    console.error("[ratelimit] limiter unavailable", error);
    return true;
  }
}
