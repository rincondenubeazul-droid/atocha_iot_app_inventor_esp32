import "server-only";
import { AiError } from "@/features/ai/provider";
import { aiErrorResponse, statusFor } from "@/features/ai/stream";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Signed-in caller of an AI endpoint, within the AI rate limit. */
export async function aiCaller(): Promise<{ user: SessionUser; supabase: Supabase }> {
  const user = await getSessionUser();
  if (!user) throw new AiError("not_authenticated");
  if (!(await rateLimit("ai", `user:${user.id}`))) throw new AiError("rate_limited");
  return { user, supabase: await createClient() };
}

/**
 * Only workspace members spend the workspace's AI credits: guests of a shared
 * page cannot use AI on it.
 */
export async function requireMember(
  supabase: Supabase,
  workspaceId: string,
  userId: string,
): Promise<void> {
  const { data } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new AiError("forbidden");
}

/** Turns an `AiError` thrown before streaming into its JSON response. */
export function handleAiError(error: unknown): Response {
  if (error instanceof AiError) return aiErrorResponse(error.key, statusFor(error.key));
  console.error("[ai] request failed", error);
  return aiErrorResponse("unexpected", 500);
}
