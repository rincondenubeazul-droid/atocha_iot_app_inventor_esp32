import { isAllowedUploadMimeType } from "@repo/editor-schema";
import { completeUploadAction, createUploadAction } from "@/features/files/actions";
import { FILES_BUCKET } from "@/features/files/constants";
import type { ActionResult } from "@/lib/action-state";
import { getBrowserClient } from "@/lib/supabase/browser";

/**
 * Uploads an image for a page and returns its permanent URL (`/api/files/<id>`).
 * The bytes go straight from the browser to Storage with a one-time token the
 * server signs after the database has checked access, type and plan limits.
 */
export async function uploadImage(pageId: string, file: File): Promise<ActionResult<string>> {
  if (!isAllowedUploadMimeType(file.type))
    return { ok: false, error: "errors.file_type_not_allowed" };
  if (file.size <= 0) return { ok: false, error: "errors.invalid_file" };

  const created = await createUploadAction({
    pageId,
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
  });
  if (!created.ok) return created;

  const { error } = await getBrowserClient()
    .storage.from(FILES_BUCKET)
    .uploadToSignedUrl(created.data.path, created.data.token, file, { contentType: file.type });
  if (error) return { ok: false, error: "errors.upload_failed" };

  const completed = await completeUploadAction({ fileId: created.data.fileId });
  return completed.ok ? { ok: true, data: completed.data.url } : completed;
}
