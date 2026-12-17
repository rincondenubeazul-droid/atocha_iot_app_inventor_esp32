import "server-only";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";

export const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Scheduled jobs (Vercel Schedules, `vercel.json`) are public routes: they require
 * `Authorization: Bearer CRON_SECRET`, and without the secret configured they are off.
 */
export function isAuthorizedCron(request: Request): boolean {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
