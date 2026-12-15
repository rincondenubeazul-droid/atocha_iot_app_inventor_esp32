import "server-only";
import { toBusinessErrorKey } from "@repo/shared";
import type { Enums } from "@repo/db";
import { creditsFor, type TokenUsage } from "@/features/ai/pricing";
import { AiError } from "@/features/ai/provider";
import { createAdminClient } from "@/lib/supabase/admin";

export type Reservation = {
  /** Charges the real cost (and releases the rest of the reservation). */
  settle: (model: string, usage: TokenUsage) => Promise<number>;
};

/**
 * Reserves credits for one AI call in the workspace (atomic, in the database).
 * Throws `plan_limit_ai` when the month's credits do not cover the estimate.
 */
export async function reserveCredits({
  workspaceId,
  userId,
  feature,
  credits,
}: {
  workspaceId: string;
  userId: string;
  feature: Enums<"ai_feature">;
  credits: number;
}): Promise<Reservation> {
  const admin = createAdminClient();
  const { error } = await admin.rpc("ai_reserve_credits", {
    p_workspace_id: workspaceId,
    p_credits: credits,
  });
  if (error) throw new AiError(toBusinessErrorKey(error));

  let settled = false;
  return {
    async settle(model, usage) {
      if (settled) return 0;
      settled = true;
      const real = creditsFor(model, usage);
      const { error: settleError } = await admin.rpc("ai_settle_credits", {
        p_workspace_id: workspaceId,
        p_user_id: userId,
        p_feature: feature,
        p_model: model,
        p_reserved: credits,
        p_credits: real,
        p_input_tokens: usage.inputTokens + usage.cacheWriteTokens,
        p_output_tokens: usage.outputTokens,
        p_cache_read_tokens: usage.cacheReadTokens,
      });
      // The reservation stays charged: never more than estimated, never free.
      if (settleError) console.error("[ai] settling credits failed", settleError.code);
      return real;
    },
  };
}
