import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ConversationSummary = { id: string; title: string; updatedAt: string };

/** The user's own AI conversations in a workspace, most recent first. */
export async function getConversations(workspaceId: string): Promise<ConversationSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, title, updated_at")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`getConversations: ${error.code}`);
  return data.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at }));
}
