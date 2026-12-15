import { indexPendingPages } from "@/features/ai/indexer";
import { isAuthorizedCron, NO_STORE } from "@/lib/cron";

/**
 * Scheduled job: indexes the pages queued for the AI chat's search. Idempotent:
 * overlapping runs claim different pages.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const report = await indexPendingPages({ limit: 200, deadlineMs: 50_000 });
  return Response.json(report, { headers: NO_STORE });
}
