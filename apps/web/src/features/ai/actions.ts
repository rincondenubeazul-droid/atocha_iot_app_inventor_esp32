"use server";

import { toBusinessErrorKey, uuidSchema } from "@repo/shared";
import { storedCitationsSchema, type ChatSource } from "@/features/ai/schemas";
import type { ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
};

/** Messages of one of the user's conversations (RLS: only their own). */
export async function getConversationAction(
  conversationId: string,
): Promise<ActionResult<ChatMessage[]>> {
  if (!uuidSchema.safeParse(conversationId).success)
    return { ok: false, error: "errors.validation" };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("search", `user:${user.id}`))) {
    return { ok: false, error: "errors.rate_limited" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_messages")
    .select("id, role, content, citations")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return { ok: false, error: `errors.${toBusinessErrorKey(error)}` };
  return {
    ok: true,
    data: data.map((m) => ({
      id: m.id,
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
      sources: m.role === "assistant" ? storedCitationsSchema.parse(m.citations) : [],
    })),
  };
}

export async function deleteConversationAction(conversationId: string): Promise<ActionResult> {
  if (!uuidSchema.safeParse(conversationId).success)
    return { ok: false, error: "errors.validation" };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("mutation", `user:${user.id}`))) {
    return { ok: false, error: "errors.rate_limited" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_conversations")
    .delete()
    .eq("id", conversationId)
    .select("id");
  if (error) return { ok: false, error: `errors.${toBusinessErrorKey(error)}` };
  if (data.length === 0) return { ok: false, error: "errors.forbidden" };
  return { ok: true, data: undefined };
}
