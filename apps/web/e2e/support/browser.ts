import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page } from "@playwright/test";

let contexts = 0;

/**
 * Gives a browser context its own client IP (`x-forwarded-for`, which the app
 * reads behind the platform proxy), so the per-IP sign-in and sign-up limits
 * apply to each visitor and not to the whole suite, which runs from one machine.
 */
export async function giveOwnClientIp(context: BrowserContext) {
  contexts += 1;
  await context.setExtraHTTPHeaders({
    // A new address per context and per run (the server keeps counting between runs).
    "x-forwarded-for": `10.${process.pid % 250}.${Math.floor(contexts / 250)}.${contexts % 250}`,
  });
}

/**
 * Prepares a browser context as a separate visitor that already chose
 * "necessary only" cookies, so the banner does not cover the page.
 */
export async function prepareContext(context: BrowserContext) {
  await giveOwnClientIp(context);
  await context.addInitScript(() => {
    window.localStorage.setItem(
      "consent.v1",
      JSON.stringify({ version: 1, analytics: false, decidedAt: new Date().toISOString() }),
    );
  });
}

/** WCAG 2.2 A/AA rules that axe can check automatically. */
export async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // Toasts are transient: the ones stacked behind the newest are semi-transparent
    // while they animate, which axe reports as low contrast. Their text is also
    // announced through Sonner's live region.
    .exclude("[data-sonner-toaster]")
    .analyze();
  const violations = results.violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target.join(" ")),
  }));
  expect(violations, `axe on ${page.url()}`).toEqual([]);
}
