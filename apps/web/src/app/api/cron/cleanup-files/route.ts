import { cleanupFiles } from "@/features/files/cleanup";
import { isAuthorizedCron, NO_STORE } from "@/lib/cron";

export const maxDuration = 60;

/** Scheduled job (daily): removes unused uploads and orphaned Storage objects. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const report = await cleanupFiles();
  console.info(JSON.stringify({ job: "files-cleanup", ...report }));
  return Response.json(report, { headers: NO_STORE });
}
