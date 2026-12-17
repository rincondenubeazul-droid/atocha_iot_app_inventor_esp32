import "server-only";
import { Constants, type Enums } from "@repo/db";
import type Stripe from "stripe";
import { emailLayout, sendEmail } from "@/lib/email";
import { APP_NAME, env } from "@/lib/env";
import { routes } from "@/lib/routes";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

const ACTIVE = ["active", "trialing", "past_due"] as const;

const iso = (seconds: number | null | undefined) =>
  seconds ? new Date(seconds * 1000).toISOString() : null;

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

/** The workspace a Stripe object belongs to: its metadata, else its customer. */
async function workspaceFor(
  metadata: Stripe.Metadata | null | undefined,
  customerId: string | null,
): Promise<string | null> {
  const fromMetadata = metadata?.workspace_id;
  if (fromMetadata) return fromMetadata;
  if (!customerId) return null;
  const { data } = await createAdminClient()
    .from("billing_customers")
    .select("workspace_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  return data?.workspace_id ?? null;
}

const STATUSES = Constants.public.Enums.subscription_status;

function toStatus(status: string): Enums<"subscription_status"> {
  const known = STATUSES.find((s) => s === status);
  if (!known) throw new Error(`unknown subscription status: ${status}`);
  return known;
}

async function syncSubscription(subscription: Stripe.Subscription, eventCreated: number) {
  const customerId = idOf(subscription.customer);
  const workspaceId = await workspaceFor(subscription.metadata, customerId);
  if (!workspaceId || !customerId) {
    console.warn("[billing] subscription without workspace", subscription.id);
    return;
  }
  const item = subscription.items.data[0];
  const { error } = await createAdminClient().rpc("billing_sync_subscription", {
    p_workspace_id: workspaceId,
    p_subscription_id: subscription.id,
    p_customer_id: customerId,
    p_status: toStatus(subscription.status),
    p_price_id: item?.price.id ?? "unknown",
    p_quantity: item?.quantity ?? 1,
    // Cancellations from the portal may set `cancel_at` instead of the flag.
    p_cancel_at_period_end: subscription.cancel_at_period_end || subscription.cancel_at !== null,
    // The generated types mark every argument as required; the SQL accepts nulls.
    p_current_period_end: iso(subscription.cancel_at ?? item?.current_period_end) as string,
    p_trial_end: iso(subscription.trial_end) as string,
    p_canceled_at: iso(subscription.canceled_at) as string,
    p_event_at: iso(eventCreated)!,
  });
  if (error) throw new Error(`billing_sync_subscription: ${error.code} ${error.message}`);
}

/** Emails the workspace's owner and admins that a payment failed. */
async function notifyPaymentFailed(invoice: Stripe.Invoice) {
  const workspaceId = await workspaceFor(
    invoice.parent?.subscription_details?.metadata,
    idOf(invoice.customer),
  );
  if (!workspaceId) return;
  const admin = createAdminClient();
  const [{ data: workspace }, { data: members }] = await Promise.all([
    admin.from("workspaces").select("name, slug").eq("id", workspaceId).maybeSingle(),
    admin
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", workspaceId)
      .in("role", ["owner", "admin"]),
  ]);
  if (!workspace || !members?.length) return;
  const { data: profiles } = await admin
    .from("profiles")
    .select("email")
    .in(
      "id",
      members.map((m) => m.user_id),
    );
  const url = `${env.NEXT_PUBLIC_SITE_URL}${routes.settings(workspace.slug)}`;
  const heading = `No hemos podido cobrar la suscripción de «${workspace.name}»`;
  const body =
    "Revisa el método de pago en los ajustes del espacio de trabajo. Volveremos a intentarlo en los próximos días; si no se puede cobrar, el espacio pasará al plan gratuito.";
  for (const { email } of profiles ?? []) {
    if (!email) continue;
    await sendEmail({
      to: email,
      subject: `${APP_NAME}: ${heading}`,
      html: emailLayout({
        heading,
        body,
        cta: { label: "Revisar el pago", url },
        footer: `Recibes este correo porque administras «${workspace.name}» en ${APP_NAME}.`,
      }),
      text: `${heading}\n\n${body}\n\n${url}`,
      idempotencyKey: `payment-failed-${invoice.id}-${email}`,
    });
  }
}

/** Applies one verified Stripe event. Throws to make Stripe retry it. */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "subscription") return;
      const workspaceId = session.client_reference_id ?? session.metadata?.workspace_id;
      const customerId = idOf(session.customer);
      if (!workspaceId || !customerId) return;
      const { error } = await createAdminClient().rpc("billing_link_customer", {
        p_workspace_id: workspaceId,
        p_customer_id: customerId,
      });
      if (error) throw new Error(`billing_link_customer: ${error.code}`);
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      await syncSubscription(event.data.object, event.created);
      return;
    case "invoice.payment_failed":
      await notifyPaymentFailed(event.data.object);
      return;
    default:
      // invoice.paid and others: the subscription events carry the state.
      return;
  }
}

/**
 * Keeps the subscription's quantity equal to the workspace's members (Pro is
 * billed per member). Best effort: called after membership changes.
 */
export async function syncSeats(workspaceId: string): Promise<void> {
  const client = stripe();
  if (!client) return;
  const admin = createAdminClient();
  const [{ data: subscription }, { count }] = await Promise.all([
    admin
      .from("subscriptions")
      .select("id, quantity")
      .eq("workspace_id", workspaceId)
      .in("status", [...ACTIVE])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("workspace_members")
      .select("user_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
  ]);
  const seats = Math.max(count ?? 1, 1);
  if (!subscription || subscription.quantity === seats) return;
  try {
    const remote = await client.subscriptions.retrieve(subscription.id);
    const item = remote.items.data[0];
    if (!item || item.quantity === seats) return;
    await client.subscriptions.update(subscription.id, {
      items: [{ id: item.id, quantity: seats }],
      proration_behavior: "create_prorations",
    });
  } catch (error) {
    console.error("[billing] syncing seats failed", error instanceof Error ? error.message : "");
  }
}
