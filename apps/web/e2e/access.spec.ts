import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, seedConsent } from "./support/browser";

test.beforeEach(async ({ context }) => {
  await seedConsent(context);
});

test("las rutas de la aplicación exigen sesión y conservan el destino", async ({ page }) => {
  await page.goto("/w");
  await expect(page).toHaveURL(/\/entrar\?next=%2Fw$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoA11yViolations(page);
});

test("las páginas de acceso son accesibles", async ({ page }) => {
  for (const path of ["/registro", "/recuperar-contrasena"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoA11yViolations(page);
  }
});

test("una invitación inexistente no revela nada", async ({ page }) => {
  await page.goto("/invitacion/no-existe");
  await expect(page).toHaveURL(/\/entrar\?next=/);
});
