import "server-only";
import { FILES_BUCKET } from "@/features/files/constants";
import { createAdminClient } from "@/lib/supabase/admin";

const BATCH = 500;
const MAX_BATCHES = 20;

export type CleanupReport = { removed: number; failed: number };

/**
 * Deletes unconfirmed uploads, files no page uses any more and Storage objects without a
 * row (rules in the `files_cleanup` migration). The database drops the rows first and
 * returns the paths; an object that fails to go here is an orphan picked up next run.
 */
export async function cleanupFiles(deadlineMs = 50_000): Promise<CleanupReport> {
  const started = Date.now();
  const admin = createAdminClient();
  const bucket = admin.storage.from(FILES_BUCKET);
  const report: CleanupReport = { removed: 0, failed: 0 };

  for (let batch = 0; batch < MAX_BATCHES && Date.now() - started < deadlineMs; batch++) {
    const { data, error } = await admin.rpc("cleanup_orphan_files", { p_limit: BATCH });
    if (error) throw new Error(`cleanup_orphan_files: ${error.message}`);
    const paths = [...new Set((data ?? []).map((row) => row.object_path))];
    if (paths.length === 0) break;
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { error: removeError } = await bucket.remove(chunk);
      if (removeError) {
        console.error("[files-cleanup] storage remove", removeError.message);
        report.failed += chunk.length;
      } else {
        report.removed += chunk.length;
      }
    }
    // A short batch means nothing is left; failed removals would loop on the same orphans.
    if (paths.length < BATCH || report.failed > 0) break;
  }
  return report;
}
