import "server-only";
import { FILES_BUCKET } from "@/features/files/constants";
import { createAdminClient } from "@/lib/supabase/admin";

/** Lifetime of the signed URLs behind `/api/files/[id]` (seconds). */
export const SIGNED_URL_TTL = 120;

function bucket() {
  return createAdminClient().storage.from(FILES_BUCKET);
}

/** One-time upload token for an object path already registered by `create_file_upload`. */
export async function createSignedUpload(objectPath: string) {
  const { data, error } = await bucket().createSignedUploadUrl(objectPath);
  if (error || !data) return null;
  return { path: data.path, token: data.token };
}

/** Size and content type of an uploaded object, or null if it does not exist. */
export async function objectInfo(objectPath: string) {
  const { data, error } = await bucket().info(objectPath);
  if (error || !data) return null;
  return { size: data.size ?? 0, contentType: data.contentType ?? "" };
}

export async function removeObject(objectPath: string) {
  await bucket().remove([objectPath]);
}

export async function createSignedReadUrl(objectPath: string): Promise<string | null> {
  const { data, error } = await bucket().createSignedUrl(objectPath, SIGNED_URL_TTL);
  return error || !data ? null : data.signedUrl;
}
