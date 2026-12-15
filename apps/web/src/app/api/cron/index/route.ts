import { timingSafeEqual } from "node:crypto";
import { indexPendingPages } from "@/features/ai/indexer";
import { serverEnv } from "@/lib/env.server";

const NO_STORE = { "Cache-Control": "no-store" };

function authorized(request: Request): boolean {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Scheduled job (Vercel Schedules, `vercel.json`): indexes the pages queued for
 * the AI chat's search. Public route, so it requires `CRON_SECRET`; without the
 * secret configured it is disabled. Idempotent: overlapping runs claim different
 * pages.
 */
export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const report = await indexPendingPages({ limit: 200, deadlineMs: 50_000 });
  return Response.json(report, { headers: NO_STORE });
}
