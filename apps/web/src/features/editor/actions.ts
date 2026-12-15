"use server";

import { parseCover } from "@repo/editor-schema";
import { toBusinessErrorKey } from "@repo/shared";
import { refresh } from "next/cache";
import type { z } from "zod";
import { setPageCoverSchema, setPageIconSchema } from "@/features/editor/schemas";
import type { ActionMessageKey, ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

type DbError = { code?: string | null; message?: string | null };

const dbError = (error: DbError | null): ActionMessageKey =>
  `errors.${toBusinessErrorKey(error ?? {})}`;
const fail = <T>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });

async function updatePage(
  pageId: string,
  values: { icon: string | null } | { cover_url: string | null },
): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return fail("errors.not_authenticated");
  if (!(await rateLimit("mutation", `user:${user.id}`))) return fail("errors.rate_limited");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .update(values)
    .eq("id", pageId)
    .is("archived_at", null)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: undefined };
}

export async function setPageIconAction(
  input: z.input<typeof setPageIconSchema>,
): Promise<ActionResult> {
  const parsed = setPageIconSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  return updatePage(parsed.data.pageId, { icon: parsed.data.icon });
}

export async function setPageCoverAction(
  input: z.input<typeof setPageCoverSchema>,
): Promise<ActionResult> {
  const parsed = setPageCoverSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const { pageId, cover } = parsed.data;

  // An uploaded cover must be a finished upload of this same page, so everyone
  // who can open the page can also load its cover.
  const parsedCover = parseCover(cover);
  if (parsedCover?.kind === "file") {
    const supabase = await createClient();
    const { data: file } = await supabase
      .from("files")
      .select("id")
      .eq("id", parsedCover.fileId)
      .eq("page_id", pageId)
      .not("uploaded_at", "is", null)
      .maybeSingle();
    if (!file) return fail("errors.invalid_file");
  }
  return updatePage(pageId, { cover_url: cover });
}
