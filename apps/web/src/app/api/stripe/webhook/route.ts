import { handleStripeEvent } from "@/features/billing/stripe-sync";
import { serverEnv } from "@/lib/env.server";
import { stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

const reply = (status: number, body: Record<string, unknown> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Stripe webhook. The signature is checked against the raw body; each event is
 * applied once (`billing_claim_event`). A failure answers 500 so Stripe retries.
 */
export async function POST(request: Request) {
  const client = stripe();
  const secret = serverEnv.STRIPE_WEBHOOK_SECRET;
  if (!client || !secret) return reply(503, { error: "billing_not_configured" });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return reply(400, { error: "missing_signature" });
  const payload = await request.text();
  let event;
  try {
    event = client.webhooks.constructEvent(payload, signature, secret);
  } catch {
    return reply(400, { error: "invalid_signature" });
  }

  const admin = createAdminClient();
  const { data: claim, error } = await admin.rpc("billing_claim_event", {
    p_event_id: event.id,
    p_type: event.type,
  });
  if (error) return reply(500, { error: "claim_failed" });
  if (claim === "duplicate") return reply(200, { received: true, duplicate: true });
  if (claim === "busy") return reply(409, { error: "in_progress" });

  try {
    await handleStripeEvent(event);
    await admin.rpc("billing_finish_event", { p_event_id: event.id });
    return reply(200, { received: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "unknown";
    console.error("[billing] webhook failed", event.type, message);
    await admin.rpc("billing_finish_event", { p_event_id: event.id, p_error: message });
    return reply(500, { error: "processing_failed" });
  }
}
