"use server";

import { fileUrl } from "@repo/editor-schema";
import { toBusinessErrorKey } from "@repo/shared";
import type { z } from "zod";
import { completeUploadSchema, createUploadSchema } from "@/features/files/schemas";
import { createSignedUpload, objectInfo, removeObject } from "@/features/files/storage";
import type { ActionMessageKey, ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const fail = <T>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });

/**
 * Step 1 of an upload: the database checks access, type and the plan's size
 * limit and registers a pending file; the server returns a one-time token so
 * the browser uploads the bytes straight to Storage (no size limit of the
 * serverless function in between).
 */
export async function createUploadAction(
  input: z.input<typeof createUploadSchema>,
): Promise<ActionResult<{ fileId: string; path: string; token: string }>> {
  const parsed = createUploadSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const user = await getSessionUser();
  if (!user) return fail("errors.not_authenticated");
  if (!(await rateLimit("upload", `user:${user.id}`))) return fail("errors.rate_limited");

  const { pageId, fileName, mimeType, size } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("create_file_upload", {
      p_page_id: pageId,
      p_file_name: fileName,
      p_mime_type: mimeType,
      p_size_bytes: size,
    })
    .single();
  if (error || !data) return fail(`errors.${toBusinessErrorKey(error)}`);

  const upload = await createSignedUpload(data.object_path);
  if (!upload) return fail("errors.upload_failed");
  return { ok: true, data: { fileId: data.file_id, path: upload.path, token: upload.token } };
}

/**
 * Step 2: checks the object that actually reached Storage (it must not be bigger
 * than declared, which the plan limit was checked against, and must keep the
 * declared type) and marks the file as ready. Anything else is deleted.
 */
export async function completeUploadAction(
  input: z.input<typeof completeUploadSchema>,
): Promise<ActionResult<{ url: string }>> {
  const parsed = completeUploadSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const user = await getSessionUser();
  if (!user) return fail("errors.not_authenticated");

  const { fileId } = parsed.data;
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("files")
    .select("id, object_path, mime_type, size_bytes, uploaded_by, uploaded_at")
    .eq("id", fileId)
    .maybeSingle();
  if (!file || file.uploaded_by !== user.id) return fail("errors.forbidden");
  if (file.uploaded_at) return { ok: true, data: { url: fileUrl(file.id) } };

  const admin = createAdminClient();
  const info = await objectInfo(file.object_path);
  if (
    !info ||
    info.size <= 0 ||
    info.size > file.size_bytes ||
    info.contentType !== file.mime_type
  ) {
    if (info) await removeObject(file.object_path);
    await admin.from("files").delete().eq("id", file.id);
    return fail(
      info && info.size > file.size_bytes ? "errors.plan_limit_file_size" : "errors.upload_failed",
    );
  }

  const { error } = await admin
    .from("files")
    .update({ uploaded_at: new Date().toISOString(), size_bytes: info.size })
    .eq("id", file.id)
    .is("uploaded_at", null);
  if (error) return fail("errors.upload_failed");
  return { ok: true, data: { url: fileUrl(file.id) } };
}
