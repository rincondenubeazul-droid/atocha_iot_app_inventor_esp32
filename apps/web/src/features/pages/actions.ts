"use server";

import {
  createPageSchema,
  movePageSchema,
  pageIdSchema,
  renamePageSchema,
  searchPagesSchema,
  toBusinessErrorKey,
} from "@repo/shared";
import { generateKeyBetween } from "fractional-indexing";
import { refresh } from "next/cache";
import type { z } from "zod";
import type { PageLocation } from "@/features/pages/tree";
import type { ActionMessageKey, ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type DbError = { code?: string | null; message?: string | null };

const dbError = (error: DbError | null): ActionMessageKey =>
  `errors.${toBusinessErrorKey(error ?? {})}`;
const fail = <T>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });

async function authorize(): Promise<
  { ok: true; userId: string } | { ok: false; error: ActionMessageKey }
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("mutation", `user:${user.id}`)))
    return { ok: false, error: "errors.rate_limited" };
  return { ok: true, userId: user.id };
}

type SiblingRow = {
  id: string;
  parent_id: string | null;
  private_owner_id: string | null;
  position: string;
  workspace_id: string;
};

function inLocation(row: SiblingRow, location: PageLocation, userId: string): boolean {
  if (location.kind === "child") return row.parent_id === location.parentId;
  return (
    row.parent_id === null &&
    (location.section === "private"
      ? row.private_owner_id === userId
      : row.private_owner_id === null)
  );
}

/** Last position used in a location (archived siblings included, to avoid ties on restore). */
async function lastPosition(
  supabase: Supabase,
  workspaceId: string,
  location: PageLocation,
  userId: string,
) {
  let query = supabase.from("pages").select("position").eq("workspace_id", workspaceId);
  if (location.kind === "child") query = query.eq("parent_id", location.parentId);
  else {
    query = query.is("parent_id", null);
    query =
      location.section === "private"
        ? query.eq("private_owner_id", userId)
        : query.is("private_owner_id", null);
  }
  const { data } = await query.order("position", { ascending: false }).limit(1);
  return data?.[0]?.position ?? null;
}

/**
 * Fractional position between two neighbours, computed on the server from the
 * stored positions (the client only says which siblings surround the drop).
 */
async function positionBetween(
  supabase: Supabase,
  workspaceId: string,
  location: PageLocation,
  userId: string,
  beforeId: string | null,
  afterId: string | null,
): Promise<string | null> {
  const ids = [beforeId, afterId].filter((id): id is string => id !== null);
  if (ids.length === 0)
    return generateKeyBetween(await lastPosition(supabase, workspaceId, location, userId), null);

  const { data } = await supabase
    .from("pages")
    .select("id, parent_id, private_owner_id, position, workspace_id")
    .in("id", ids);
  const rows = new Map((data ?? []).map((r) => [r.id, r]));
  const before = beforeId ? rows.get(beforeId) : undefined;
  const after = afterId ? rows.get(afterId) : undefined;
  const valid = (row: SiblingRow | undefined, id: string | null) =>
    id === null ||
    (row !== undefined && row.workspace_id === workspaceId && inLocation(row, location, userId));
  if (!valid(before, beforeId) || !valid(after, afterId)) return null;

  try {
    return generateKeyBetween(before?.position ?? null, after?.position ?? null);
  } catch {
    // Neighbours with equal keys (concurrent edits): append instead of failing.
    return generateKeyBetween(await lastPosition(supabase, workspaceId, location, userId), null);
  }
}

export async function createPageAction(
  input: z.input<typeof createPageSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createPageSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const { workspaceId, location, title } = parsed.data;
  const supabase = await createClient();
  const position = generateKeyBetween(
    await lastPosition(supabase, workspaceId, location, auth.userId),
    null,
  );
  const { data, error } = await supabase
    .from("pages")
    .insert({
      workspace_id: workspaceId,
      parent_id: location.kind === "child" ? location.parentId : null,
      private_owner_id:
        location.kind === "root" && location.section === "private" ? auth.userId : null,
      title: title ?? "",
      position,
    })
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error));
  refresh();
  return { ok: true, data: { id: data.id } };
}

export async function renamePageAction(
  input: z.input<typeof renamePageSchema>,
): Promise<ActionResult<undefined>> {
  const parsed = renamePageSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .update({ title: parsed.data.title.trim() })
    .eq("id", parsed.data.pageId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: undefined };
}

export async function movePageAction(
  input: z.input<typeof movePageSchema>,
): Promise<ActionResult<{ position: string }>> {
  const parsed = movePageSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const { pageId, location, beforeId, afterId } = parsed.data;
  if (
    beforeId === pageId ||
    afterId === pageId ||
    (location.kind === "child" && location.parentId === pageId)
  ) {
    return fail("errors.validation");
  }
  const supabase = await createClient();
  const { data: page } = await supabase
    .from("pages")
    .select("workspace_id")
    .eq("id", pageId)
    .maybeSingle();
  if (!page) return fail("errors.page_not_found");

  const position = await positionBetween(
    supabase,
    page.workspace_id,
    location,
    auth.userId,
    beforeId,
    afterId,
  );
  if (!position) return fail("errors.unexpected");

  // The section of a child page is inherited by the trigger; only roots choose it.
  const update =
    location.kind === "child"
      ? { parent_id: location.parentId, position }
      : {
          parent_id: null,
          private_owner_id: location.section === "private" ? auth.userId : null,
          position,
        };
  const { data, error } = await supabase.from("pages").update(update).eq("id", pageId).select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: { position } };
}

export async function archivePageAction(
  input: z.input<typeof pageIdSchema>,
): Promise<ActionResult<undefined>> {
  const parsed = pageIdSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .update({ archived_at: new Date().toISOString(), archived_by: auth.userId })
    .eq("id", parsed.data.pageId)
    .is("archived_at", null)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: undefined };
}

export async function restorePageAction(
  input: z.input<typeof pageIdSchema>,
): Promise<ActionResult<undefined>> {
  const parsed = pageIdSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_page", { p_page_id: parsed.data.pageId });
  if (error) return fail(dbError(error));
  refresh();
  return { ok: true, data: undefined };
}

export async function deletePageForeverAction(
  input: z.input<typeof pageIdSchema>,
): Promise<ActionResult<undefined>> {
  const parsed = pageIdSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pages")
    .delete()
    .eq("id", parsed.data.pageId)
    .select("id");
  if (error) return fail(dbError(error));
  // RLS only allows deleting archived pages with full access.
  if (data.length === 0) return fail("errors.forbidden");
  refresh();
  return { ok: true, data: undefined };
}

export type SearchResult = { id: string; title: string; icon: string | null; isPrivate: boolean };

export async function searchPagesAction(
  input: z.input<typeof searchPagesSchema>,
): Promise<ActionResult<SearchResult[]>> {
  const parsed = searchPagesSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const user = await getSessionUser();
  if (!user) return fail("errors.not_authenticated");
  if (!(await rateLimit("search", `user:${user.id}`))) return fail("errors.rate_limited");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_pages", {
    p_workspace_id: parsed.data.workspaceId,
    p_query: parsed.data.query,
    p_limit: 20,
  });
  if (error) return fail(dbError(error));
  return {
    ok: true,
    data: data
      .filter((p) => p.database_id === null)
      .map((p) => ({
        id: p.id,
        title: p.title,
        icon: p.icon,
        isPrivate: p.private_owner_id !== null,
      })),
  };
}
