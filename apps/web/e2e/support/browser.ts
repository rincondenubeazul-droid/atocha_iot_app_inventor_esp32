import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page } from "@playwright/test";

/** Stores a "necessary only" cookie choice so the banner does not cover the page. */
export async function seedConsent(context: BrowserContext) {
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
