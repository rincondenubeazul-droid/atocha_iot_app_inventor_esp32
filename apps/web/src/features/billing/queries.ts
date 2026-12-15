import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const billingStatusSchema = z.object({
  plan: z.enum(["free", "pro"]),
  has_customer: z.boolean(),
  members: z.number(),
  subscription: z
    .object({
      status: z.string(),
      price_id: z.string(),
      quantity: z.number(),
      cancel_at_period_end: z.boolean(),
      current_period_end: z.string().nullable(),
      trial_end: z.string().nullable(),
    })
    .nullable(),
});
export type BillingStatus = z.infer<typeof billingStatusSchema>;

/** Plan and subscription of a workspace (owner/admin only; null otherwise). */
export async function getBillingStatus(workspaceId: string): Promise<BillingStatus | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_billing_status", {
    p_workspace_id: workspaceId,
  });
  if (error) return null;
  return billingStatusSchema.parse(data);
}
