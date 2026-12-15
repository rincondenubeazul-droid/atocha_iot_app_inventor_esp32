import { aiCaller, handleAiError, requireMember } from "@/features/ai/access";
import { reserveCredits } from "@/features/ai/credits";
import { alternatingHistory } from "@/features/ai/history";
import { indexPendingPages } from "@/features/ai/indexer";
import { reservationFor } from "@/features/ai/pricing";
import { CHAT_SYSTEM, chatUserTurn } from "@/features/ai/prompts";
import { aiMode, AiError, streamCompletion } from "@/features/ai/provider";
import { retrieve } from "@/features/ai/retrieval";
import { chatRequestSchema } from "@/features/ai/schemas";
import { aiStreamResponse, relayCompletion } from "@/features/ai/stream";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_TOKENS = 4000;
const HISTORY_MESSAGES = 10;
const TITLE_CHARS = 80;

/**
 * Chat over the workspace's pages. The answer cites the retrieved pages as [n];
 * only pages the user can read are retrieved. NDJSON events: `meta`
 * (conversation and sources), `text` deltas, then `done` or `error`.
 */
export async function POST(request: Request) {
  try {
    const { user, supabase } = await aiCaller();
    const parsed = chatRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AiError("validation");
    const { workspaceId, message } = parsed.data;
    await requireMember(supabase, workspaceId, user.id);
    if (!aiMode()) throw new AiError("ai_not_configured");

    let conversationId = parsed.data.conversationId;
    let history: { role: string; content: string }[] = [];
    if (conversationId) {
      const { data: conversation } = await supabase
        .from("ai_conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!conversation) throw new AiError("forbidden");
      const { data: messages } = await supabase
        .from("ai_messages")
        .select("role, content")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(HISTORY_MESSAGES);
      history = (messages ?? []).reverse();
    }

    // Pages edited a moment ago are found too, without waiting for the scheduled job.
    await indexPendingPages({ workspaceId, limit: 5, deadlineMs: 4000 });
    const { sources, prompt: promptSources } = await retrieve(supabase, workspaceId, message);

    const turns = [
      ...alternatingHistory(history),
      { role: "user" as const, content: chatUserTurn(message, promptSources) },
    ];
    const model = serverEnv.AI_MODEL_CHAT;
    const promptChars = turns.reduce((sum, t) => sum + t.content.length, CHAT_SYSTEM.length);
    const reservation = await reserveCredits({
      workspaceId,
      userId: user.id,
      feature: "chat",
      credits: reservationFor(model, promptChars, MAX_TOKENS),
    });

    if (!conversationId) {
      const { data: created, error } = await supabase
        .from("ai_conversations")
        .insert({
          workspace_id: workspaceId,
          user_id: user.id,
          title: message.slice(0, TITLE_CHARS),
        })
        .select("id")
        .single();
      if (error || !created) {
        await reservation.settle(model, {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        });
        throw new AiError("unexpected");
      }
      conversationId = created.id;
    }
    const conversation = conversationId;
    const admin = createAdminClient();
    await admin
      .from("ai_messages")
      .insert({ conversation_id: conversation, role: "user", content: message });

    return aiStreamResponse(async (send) => {
      send({ type: "meta", conversationId: conversation, sources });
      const answer = await relayCompletion({
        start: () =>
          streamCompletion({
            model,
            system: CHAT_SYSTEM,
            messages: turns,
            maxTokens: MAX_TOKENS,
            effort: "medium",
            signal: request.signal,
          }),
        reservation,
        send,
        model,
        promptChars,
      });
      await admin.from("ai_messages").insert({
        conversation_id: conversation,
        role: "assistant",
        content: answer.text,
        citations: sources,
        model: answer.model,
        input_tokens: answer.usage.inputTokens + answer.usage.cacheReadTokens,
        output_tokens: answer.usage.outputTokens,
      });
      await supabase
        .from("ai_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversation);
    });
  } catch (error) {
    return handleAiError(error);
  }
}
