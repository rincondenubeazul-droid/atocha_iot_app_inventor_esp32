import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import Stripe from "stripe";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";
import { workspaceIdBySlug } from "./support/supabase";

/**
 * Phase 6 acceptance without reaching Stripe: the test signs webhook events with
 * the same secret as the web server (STRIPE_WEBHOOK_SECRET, from the environment
 * or apps/web/.env.local) and checks that the plan follows them.
 */

function webhookSecret(): string {
  if (process.env.STRIPE_WEBHOOK_SECRET) return process.env.STRIPE_WEBHOOK_SECRET;
  const file = readFileSync(join(process.cwd(), ".env.local"), "utf8");
  const match = /^STRIPE_WEBHOOK_SECRET=(.+)$/m.exec(file);
  if (!match) throw new Error("STRIPE_WEBHOOK_SECRET is not set for the E2E run");
  return match[1]!.trim();
}

const signer = new Stripe("sk_test_e2e_unused");
let sequence = 0;

async function sendEvent(page: Page, type: string, object: Record<string, unknown>, id?: string) {
  const event = {
    id: id ?? `evt_e2e${Date.now()}x${++sequence}`,
    object: "event",
    type,
    created: Math.floor(Date.now() / 1000) + sequence,
    livemode: false,
    data: { object },
  };
  const payload = JSON.stringify(event);
  const signature = signer.webhooks.generateTestHeaderString({ payload, secret: webhookSecret() });
  const response = await page.request.post("/api/stripe/webhook", {
    data: payload,
    headers: { "content-type": "application/json", "stripe-signature": signature },
  });
  return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
}

function subscription(workspaceId: string, status: string, suffix: string) {
  const periodEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
  return {
    id: `sub_e2e${suffix}`,
    object: "subscription",
    customer: `cus_e2e${suffix}`,
    status,
    metadata: { workspace_id: workspaceId },
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: status === "canceled" ? Math.floor(Date.now() / 1000) : null,
    trial_end: null,
    items: {
      object: "list",
      data: [{ price: { id: "price_e2e_month" }, quantity: 1, current_period_end: periodEnd }],
    },
  };
}

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

test("facturación: el plan sigue a los webhooks de Stripe", async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithNewWorkspace(page, "billing");
  const slug = /\/w\/([a-z0-9-]+)\//.exec(page.url())![1]!;
  const workspaceId = await workspaceIdBySlug(slug);
  const suffix = workspaceId.slice(0, 8);
  const billing = page.getByRole("region", { name: "Facturación" });

  await test.step("plan Gratis con las opciones de pago", async () => {
    await page.goto(`/w/${slug}/ajustes`);
    await expect(billing.getByRole("heading", { name: "Plan Pro" })).toBeVisible();
    await expect(billing.getByRole("button", { name: "Pasar a Pro (mensual)" })).toBeVisible();
    await expect(billing.getByRole("button", { name: "Pasar a Pro (anual)" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  await test.step("una firma incorrecta se rechaza", async () => {
    const response = await page.request.post("/api/stripe/webhook", {
      data: "{}",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=bad" },
    });
    expect(response.status()).toBe(400);
  });

  await test.step("suscripción creada → Pro (y el evento repetido no hace nada)", async () => {
    const id = `evt_e2ecreated${suffix}`;
    const created = subscription(workspaceId, "active", suffix);
    expect((await sendEvent(page, "customer.subscription.created", created, id)).status).toBe(200);
    const again = await sendEvent(page, "customer.subscription.created", created, id);
    expect(again).toEqual({ status: 200, body: { received: true, duplicate: true } });

    await page.reload();
    await expect(billing.getByText("Plan Pro activo")).toBeVisible();
    await expect(billing.getByText(/1 miembro facturado · se renueva el/)).toBeVisible();
    await expect(billing.getByRole("button", { name: "Gestionar suscripción" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Uso del plan" })).toContainText("Plan: Pro");
  });

  await test.step("pago fallido → aviso", async () => {
    const pastDue = subscription(workspaceId, "past_due", suffix);
    expect((await sendEvent(page, "customer.subscription.updated", pastDue)).status).toBe(200);
    await page.reload();
    await expect(billing.getByRole("alert")).toContainText("El último pago ha fallado");
  });

  await test.step("suscripción cancelada → vuelve a Gratis", async () => {
    const canceled = subscription(workspaceId, "canceled", suffix);
    expect((await sendEvent(page, "customer.subscription.deleted", canceled)).status).toBe(200);
    await page.reload();
    await expect(billing.getByRole("button", { name: "Pasar a Pro (mensual)" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Uso del plan" })).toContainText("Plan: Gratis");
  });
});
