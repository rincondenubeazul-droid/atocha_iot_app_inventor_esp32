import "server-only";
import Stripe from "stripe";
import { serverEnv } from "@/lib/env.server";

let client: Stripe | undefined;

/** Stripe client, or null when billing is not configured. */
export function stripe(): Stripe | null {
  if (!serverEnv.STRIPE_SECRET_KEY) return null;
  client ??= new Stripe(serverEnv.STRIPE_SECRET_KEY, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "notas-orbi" },
  });
  return client;
}

/** Checkout is offered only with the key and both Pro prices configured. */
export function billingEnabled(): boolean {
  return Boolean(
    serverEnv.STRIPE_SECRET_KEY &&
    serverEnv.STRIPE_PRICE_PRO_MONTHLY &&
    serverEnv.STRIPE_PRICE_PRO_YEARLY,
  );
}
