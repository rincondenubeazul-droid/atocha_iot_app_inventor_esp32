"use server";

import { toBusinessErrorKey, uuidSchema } from "@repo/shared";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-state";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { rateLimit } from "@/lib/ratelimit";
import { routes } from "@/lib/routes";
import { billingEnabled, stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const checkoutSchema = z.object({ workspaceId: uuidSchema, interval: z.enum(["month", "year"]) });

type Billable = { workspaceId: string; slug: string; name: string; email: string; seats: number };

/** Owner/admin of the workspace, within the rate limit, with billing configured. */
async function billable(workspaceId: string): Promise<ActionResult<Billable>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "errors.not_authenticated" };
  if (!(await rateLimit("mutation", `user:${user.id}`))) {
    return { ok: false, error: "errors.rate_limited" };
  }
  if (!billingEnabled()) return { ok: false, error: "errors.billing_not_configured" };
  const supabase = await createClient();
  const { data: status, error } = await supabase.rpc("get_billing_status", {
    p_workspace_id: workspaceId,
  });
  if (error) return { ok: false, error: `errors.${toBusinessErrorKey(error)}` };
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("slug, name")
    .eq("id", workspaceId)
    .single();
  if (!workspace) return { ok: false, error: "errors.forbidden" };
  const seats = Number((status as { members?: number } | null)?.members ?? 1);
  return {
    ok: true,
    data: { workspaceId, slug: workspace.slug, name: workspace.name, email: user.email, seats },
  };
}

/** The workspace's Stripe customer, created on first use. */
async function customerFor(target: Billable): Promise<string> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("workspace_id", target.workspaceId)
    .maybeSingle();
  if (existing) return existing.stripe_customer_id;
  const customer = await stripe()!.customers.create(
    {
      email: target.email,
      name: target.name,
      metadata: { workspace_id: target.workspaceId },
    },
    { idempotencyKey: `customer-${target.workspaceId}` },
  );
  const { error } = await admin.rpc("billing_link_customer", {
    p_workspace_id: target.workspaceId,
    p_customer_id: customer.id,
  });
  if (error) throw new Error(`billing_link_customer: ${error.code}`);
  return customer.id;
}

/**
 * Starts a Stripe Checkout for the Pro plan, billed per member. Returns the URL
 * to open; a workspace that already pays is sent to the customer portal.
 */
export async function startCheckoutAction(
  input: z.input<typeof checkoutSchema>,
): Promise<ActionResult<{ url: string }>> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  const target = await billable(parsed.data.workspaceId);
  if (!target.ok) return target;

  const { data: active } = await createAdminClient()
    .from("subscriptions")
    .select("id")
    .eq("workspace_id", target.data.workspaceId)
    .in("status", ["active", "trialing", "past_due", "unpaid", "paused"])
    .limit(1);
  if (active?.length) return openPortalAction({ workspaceId: target.data.workspaceId });

  const settingsUrl = `${env.NEXT_PUBLIC_SITE_URL}${routes.settings(target.data.slug)}`;
  try {
    const customer = await customerFor(target.data);
    const session = await stripe()!.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: target.data.workspaceId,
      line_items: [
        {
          price:
            parsed.data.interval === "year"
              ? serverEnv.STRIPE_PRICE_PRO_YEARLY!
              : serverEnv.STRIPE_PRICE_PRO_MONTHLY!,
          quantity: target.data.seats,
        },
      ],
      subscription_data: { metadata: { workspace_id: target.data.workspaceId } },
      metadata: { workspace_id: target.data.workspaceId },
      automatic_tax: { enabled: true },
      tax_id_collection: { enabled: true },
      customer_update: { address: "auto", name: "auto" },
      billing_address_collection: "required",
      allow_promotion_codes: true,
      locale: "es",
      success_url: `${settingsUrl}?pago=ok#facturacion`,
      cancel_url: `${settingsUrl}#facturacion`,
    });
    if (!session.url) return { ok: false, error: "errors.billing_unavailable" };
    return { ok: true, data: { url: session.url } };
  } catch (error) {
    console.error("[billing] checkout failed", error instanceof Error ? error.message : "");
    return { ok: false, error: "errors.billing_unavailable" };
  }
}

/** Opens the Stripe customer portal (payment method, invoices, plan, cancel). */
export async function openPortalAction(input: {
  workspaceId: string;
}): Promise<ActionResult<{ url: string }>> {
  if (!uuidSchema.safeParse(input.workspaceId).success) {
    return { ok: false, error: "errors.validation" };
  }
  const target = await billable(input.workspaceId);
  if (!target.ok) return target;
  const { data: customer } = await createAdminClient()
    .from("billing_customers")
    .select("stripe_customer_id")
    .eq("workspace_id", target.data.workspaceId)
    .maybeSingle();
  if (!customer) return { ok: false, error: "errors.billing_no_customer" };
  try {
    const session = await stripe()!.billingPortal.sessions.create({
      customer: customer.stripe_customer_id,
      locale: "es",
      return_url: `${env.NEXT_PUBLIC_SITE_URL}${routes.settings(target.data.slug)}#facturacion`,
    });
    return { ok: true, data: { url: session.url } };
  } catch (error) {
    console.error("[billing] portal failed", error instanceof Error ? error.message : "");
    return { ok: false, error: "errors.billing_unavailable" };
  }
}
