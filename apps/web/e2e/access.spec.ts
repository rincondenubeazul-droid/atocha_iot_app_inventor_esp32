import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext } from "./support/browser";

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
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

test("los documentos legales se enlazan desde el pie y son accesibles", async ({ page }) => {
  for (const name of ["Privacidad", "Términos", "Cookies", "Aviso legal"]) {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Enlaces legales" })
      .getByRole("link", { name, exact: true })
      .click();
    await expect(page).toHaveURL(/\/legal\/[a-z-]+$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("pendiente de revisión legal");
    await expectNoA11yViolations(page);
  }
});

test("una visita anónima no guarda cookies", async ({ page, context }) => {
  await page.goto("/");
  await page.goto("/entrar");
  await page.goto("/legal/privacidad");
  expect(await context.cookies()).toEqual([]);
});
