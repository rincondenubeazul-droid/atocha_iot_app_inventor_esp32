import { aiCaller, handleAiError, requireMember } from "@/features/ai/access";
import { reserveCredits } from "@/features/ai/credits";
import { reservationFor } from "@/features/ai/pricing";
import {
  continuePrompt,
  INLINE_SYSTEM,
  rewritePrompt,
  summarizePrompt,
} from "@/features/ai/prompts";
import { aiMode, AiError, streamCompletion } from "@/features/ai/provider";
import { inlineRequestSchema, type InlineRequest } from "@/features/ai/schemas";
import { aiStreamResponse, relayCompletion } from "@/features/ai/stream";
import { hasAccess } from "@/features/sharing/access";
import { serverEnv } from "@/lib/env.server";

const MAX_TOKENS = 3000;

function promptFor(input: InlineRequest): string {
  switch (input.action) {
    case "summarize":
      return summarizePrompt(input.text);
    case "rewrite":
      return rewritePrompt(input.style, input.text);
    case "continue":
      return continuePrompt(input.title, input.text);
  }
}

/**
 * AI writing actions on a page (summarize, rewrite, continue). Needs edit access
 * to the page and workspace membership; answers with NDJSON events (`text`
 * deltas, then `done` or `error`). The editor decides what to do with the text.
 */
export async function POST(request: Request) {
  try {
    const { user, supabase } = await aiCaller();
    const parsed = inlineRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AiError("validation");
    const input = parsed.data;

    const [{ data: page }, { data: access }] = await Promise.all([
      supabase.from("pages").select("workspace_id").eq("id", input.pageId).maybeSingle(),
      supabase.rpc("my_page_access", { p_page_id: input.pageId }),
    ]);
    if (!page) throw new AiError("page_not_found");
    if (!hasAccess(access ?? null, "edit")) throw new AiError("forbidden");
    await requireMember(supabase, page.workspace_id, user.id);
    if (!aiMode()) throw new AiError("ai_not_configured");

    const model = serverEnv.AI_MODEL_INLINE;
    const prompt = promptFor(input);
    const promptChars = INLINE_SYSTEM.length + prompt.length;
    const reservation = await reserveCredits({
      workspaceId: page.workspace_id,
      userId: user.id,
      feature: input.action,
      credits: reservationFor(model, promptChars, MAX_TOKENS),
    });

    return aiStreamResponse(async (send) => {
      await relayCompletion({
        start: () =>
          streamCompletion({
            model,
            system: INLINE_SYSTEM,
            messages: [{ role: "user", content: prompt }],
            maxTokens: MAX_TOKENS,
            effort: "low",
            signal: request.signal,
          }),
        reservation,
        send,
        model,
        promptChars,
      });
    });
  } catch (error) {
    return handleAiError(error);
  }
}
