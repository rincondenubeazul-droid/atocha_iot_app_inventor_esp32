"use server";

import type { TablesInsert } from "@repo/db";
import { toBusinessErrorKey } from "@repo/shared";
import type { z } from "zod";
import {
  commentRefSchema,
  createThreadSchema,
  editCommentSchema,
  reactionToggleSchema,
  replySchema,
  resolveThreadSchema,
  toCommentBody,
} from "@/features/comments/schemas";
import type { ActionMessageKey, ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

type DbError = { code?: string | null; message?: string | null };
const dbError = (error: DbError | null): ActionMessageKey =>
  `errors.${toBusinessErrorKey(error ?? {})}`;
const fail = <T = undefined>(error: ActionMessageKey): ActionResult<T> => ({ ok: false, error });
const validationError = (error: z.ZodError): ActionMessageKey =>
  (error.issues[0]?.message as ActionMessageKey | undefined) ?? "errors.validation";

/** Session + per-user rate limit; the database checks the page access. */
async function authorize(): Promise<
  { ok: true; userId: string } | { ok: false; error: ActionMessageKey }
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("comment", `user:${user.id}`)))
    return { ok: false, error: "errors.rate_limited" };
  return { ok: true, userId: user.id };
}

export async function createThreadAction(
  input: z.input<typeof createThreadSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createThreadSchema.safeParse(input);
  if (!parsed.success) return fail(validationError(parsed.error));
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_comment_thread", {
    p_page_id: parsed.data.pageId,
    p_body: toCommentBody(parsed.data.text),
  });
  if (error || !data) return fail(dbError(error));
  return { ok: true, data: { id: data } };
}

export async function replyAction(input: z.input<typeof replySchema>): Promise<ActionResult> {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail(validationError(parsed.error));
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  // The author is set by a trigger (it is not a column the client may write).
  const row = {
    thread_id: parsed.data.threadId,
    page_id: parsed.data.pageId,
    body: toCommentBody(parsed.data.text),
  } as TablesInsert<"comments">;
  const { error } = await supabase.from("comments").insert(row);
  if (error) return fail(dbError(error));
  return { ok: true, data: undefined };
}

export async function editCommentAction(
  input: z.input<typeof editCommentSchema>,
): Promise<ActionResult> {
  const parsed = editCommentSchema.safeParse(input);
  if (!parsed.success) return fail(validationError(parsed.error));
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comments")
    .update({ body: toCommentBody(parsed.data.text) })
    .eq("id", parsed.data.commentId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  return { ok: true, data: undefined };
}

export async function deleteCommentAction(
  input: z.input<typeof commentRefSchema>,
): Promise<ActionResult> {
  const parsed = commentRefSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comments")
    .delete()
    .eq("id", parsed.data.commentId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  return { ok: true, data: undefined };
}

export async function resolveThreadAction(
  input: z.input<typeof resolveThreadSchema>,
): Promise<ActionResult> {
  const parsed = resolveThreadSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  // A trigger stamps the real time and who resolved it.
  const { data, error } = await supabase
    .from("comment_threads")
    .update({ resolved_at: parsed.data.resolved ? new Date().toISOString() : null })
    .eq("id", parsed.data.threadId)
    .select("id");
  if (error) return fail(dbError(error));
  if (data.length === 0) return fail("errors.forbidden");
  return { ok: true, data: undefined };
}

export async function toggleReactionAction(
  input: z.input<typeof reactionToggleSchema>,
): Promise<ActionResult> {
  const parsed = reactionToggleSchema.safeParse(input);
  if (!parsed.success) return fail("errors.validation");
  const auth = await authorize();
  if (!auth.ok) return fail(auth.error);

  const supabase = await createClient();
  const { commentId, emoji, on } = parsed.data;
  const { error } = on
    ? await supabase
        .from("comment_reactions")
        .insert({ comment_id: commentId, emoji } as TablesInsert<"comment_reactions">)
    : await supabase
        .from("comment_reactions")
        .delete()
        .eq("comment_id", commentId)
        .eq("emoji", emoji)
        .eq("user_id", auth.userId);
  // Reacting twice with the same emoji (two tabs) is not an error.
  if (error?.code === "23505") return { ok: true, data: undefined };
  if (error) return fail(dbError(error));
  return { ok: true, data: undefined };
}
