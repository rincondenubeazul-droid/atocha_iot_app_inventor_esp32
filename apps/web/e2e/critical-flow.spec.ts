import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext, giveOwnClientIp } from "./support/browser";
import { createConfirmedUser, linkFromEmail, PASSWORD, uniqueEmail } from "./support/supabase";

/**
 * Critical Phase 1 flow: sign up with email confirmation, create a workspace,
 * organise pages (create, nest, move, trash, search) and invite someone who
 * joins and only sees what is shared.
 */
test.beforeEach(async ({ context }) => {
  await giveOwnClientIp(context);
});

test("registro, espacio de trabajo, páginas e invitación", async ({ page, browser }) => {
  const ownerEmail = uniqueEmail("owner");
  const inviteeEmail = uniqueEmail("invitee");
  const sidebar = page.getByRole("navigation", { name: "Barra lateral" });
  const shared = sidebar.getByRole("region", { name: "Espacio de trabajo" });
  const privateSection = sidebar.getByRole("region", { name: "Privado" });
  // Role locators skip hidden content: Cache Components keeps the previous page in a hidden <Activity>.
  const pageTitle = page.getByRole("textbox", { name: "Título de la página" });

  /** Clicks something that opens a new page and waits until the URL changes. */
  async function openNewPage(trigger: () => Promise<void>) {
    const before = page.url();
    await trigger();
    await page.waitForURL(
      (url) => url.toString() !== before && /\/p\/[0-9a-f-]{36}$/.test(url.pathname),
    );
  }

  await test.step("la landing pide consentimiento y se puede rechazar", async () => {
    await page.goto("/");
    const banner = page.getByRole("region", { name: "Usamos cookies" });
    await expect(banner).toBeVisible();
    await expectNoA11yViolations(page);
    await banner.getByRole("button", { name: "Solo imprescindibles" }).click();
    await expect(banner).toBeHidden();
  });

  await test.step("registro con confirmación por correo", async () => {
    await page.goto("/registro");
    await page.getByLabel("Nombre").fill("Ana E2E");
    await page.getByLabel("Correo electrónico").fill(ownerEmail);
    await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await page.getByRole("checkbox", { name: /Acepto los/ }).check();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(page).toHaveURL(/\/revisa-tu-correo/);

    await page.goto(await linkFromEmail(ownerEmail, "/auth/confirm"));
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  await test.step("onboarding: espacio de trabajo con página de bienvenida", async () => {
    // Wait for the form: axe must not run while the redirect is still in flight.
    await expect(page.getByLabel("Nombre del espacio de trabajo")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByLabel("Nombre del espacio de trabajo").fill("Equipo E2E");
    await page.getByRole("button", { name: "Crear espacio de trabajo" }).click();
    await expect(page).toHaveURL(/\/w\/equipo-e2e-[0-9a-f]{6}\/p\/[0-9a-f-]{36}$/);
    await expect(pageTitle).toHaveValue("Bienvenida");
    await expect(shared.getByRole("link", { name: "Bienvenida" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
  const workspacePath = new URL(page.url()).pathname.replace(/\/p\/.*$/, "");

  await test.step("crear, renombrar y anidar páginas", async () => {
    await openNewPage(() =>
      shared.getByRole("button", { name: "Añadir página en Espacio de trabajo" }).click(),
    );
    await expect(pageTitle).toHaveValue("");
    await pageTitle.fill("Plan de lanzamiento");
    await expect(shared.getByRole("link", { name: "Plan de lanzamiento" })).toBeVisible();

    await openNewPage(() =>
      shared.getByRole("button", { name: "Añadir subpágina en «Plan de lanzamiento»" }).click(),
    );
    await pageTitle.fill("Tareas");
    await expect(shared.getByRole("link", { name: "Tareas" })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Ruta de la página" }).getByRole("link", {
        name: "Plan de lanzamiento",
      }),
    ).toBeVisible();
  });

  await test.step("mover a Privado con «Mover a…» (alternativa a arrastrar)", async () => {
    await shared.getByRole("button", { name: "Acciones de «Plan de lanzamiento»" }).click();
    await page.getByRole("menuitem", { name: "Mover a…" }).click();
    const dialog = page.getByRole("dialog", { name: "Mover «Plan de lanzamiento» a…" });
    await dialog.getByRole("option", { name: /Privado/ }).click();
    await expect(privateSection.getByRole("link", { name: "Plan de lanzamiento" })).toBeVisible();
    await expect(shared.getByRole("link", { name: "Plan de lanzamiento" })).toHaveCount(0);
  });

  await test.step("papelera: archivar, deshacer y restaurar", async () => {
    const plan = privateSection.getByRole("link", { name: "Plan de lanzamiento" });
    await privateSection.getByRole("button", { name: "Acciones de «Plan de lanzamiento»" }).click();
    await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
    await expect(plan).toHaveCount(0);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(plan).toBeVisible();

    await privateSection.getByRole("button", { name: "Acciones de «Plan de lanzamiento»" }).click();
    await page.getByRole("menuitem", { name: "Mover a la papelera" }).click();
    await expect(plan).toHaveCount(0);
    await sidebar.getByRole("link", { name: "Papelera" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Papelera" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Restaurar: Plan de lanzamiento" }).click();
    await expect(plan).toBeVisible();
  });

  await test.step("búsqueda rápida (Ctrl+K), sin acentos ni mayúsculas", async () => {
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Buscar páginas" });
    await dialog.getByRole("combobox").fill("LANZAMIENTO");
    await dialog.getByRole("option", { name: /Plan de lanzamiento/ }).click();
    await expect(pageTitle).toHaveValue("Plan de lanzamiento");
  });

  await test.step("arrastrar una subpágina dentro de otra sección", async () => {
    const source = privateSection.getByRole("link", { name: "Tareas" });
    const target = shared.getByRole("link", { name: "Bienvenida" });
    await expect(source).toBeVisible();
    const from = (await source.boundingBox())!;
    const to = (await target.boundingBox())!;
    // dnd-kit starts dragging after 6px of pointer movement.
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, {
      steps: 4,
    });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await page.mouse.up();

    await expect(shared.getByRole("link", { name: "Tareas" })).toBeVisible();
    await expect(privateSection.getByRole("link", { name: "Tareas" })).toHaveCount(0);
    await page.reload();
    await expect(shared.getByRole("link", { name: "Tareas" })).toBeVisible();
  });

  let inviteLink = "";
  await test.step("ajustes: invitar a una persona", async () => {
    await sidebar.getByRole("link", { name: "Ajustes" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Ajustes del espacio de trabajo" }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Invitar" }).click();
    const dialog = page.getByRole("dialog", { name: "Invitar al espacio de trabajo" });
    await dialog.getByLabel("Correo electrónico").fill(inviteeEmail);
    await dialog.getByRole("button", { name: "Invitar" }).click();
    const link = dialog.getByLabel("Enlace de invitación");
    await expect(link).toHaveValue(/\/invitacion\/[A-Za-z0-9_-]{43}$/);
    inviteLink = await link.inputValue();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("region", { name: "Miembros" }).getByText(inviteeEmail),
    ).toBeVisible();
  });

  await test.step("la persona invitada acepta y solo ve lo compartido", async () => {
    await createConfirmedUser(inviteeEmail, "Beto E2E");
    const context = await browser.newContext({ locale: "es-ES" });
    await prepareContext(context);
    const guest = await context.newPage();

    await guest.goto(inviteLink);
    await expect(guest).toHaveURL(/\/entrar\?next=/);
    await guest.getByLabel("Correo electrónico").fill(inviteeEmail);
    await guest.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await guest.getByRole("button", { name: "Entrar" }).click();

    // Created through the admin API, so the legal documents are still pending.
    await expect(guest).toHaveURL(/\/aceptar-condiciones/);
    await guest.getByRole("checkbox", { name: /He leído y acepto/ }).check();
    await guest.getByRole("button", { name: "Aceptar y continuar" }).click();

    await expect(guest).toHaveURL(/\/invitacion\//);
    // The URL changes before the new page renders: wait for it before running axe.
    await expect(guest.getByRole("button", { name: "Unirme" })).toBeVisible();
    await expect(guest).toHaveTitle(/.+/);
    await expectNoA11yViolations(guest);
    await guest.getByRole("button", { name: "Unirme" }).click();
    await expect(guest).toHaveURL(new RegExp(`${workspacePath}(/|$)`));
    const guestSidebar = guest.getByRole("navigation", { name: "Barra lateral" });
    await expect(guestSidebar.getByRole("link", { name: "Bienvenida" })).toBeVisible();
    await expect(guestSidebar.getByRole("link", { name: "Plan de lanzamiento" })).toHaveCount(0);
    await context.close();
  });

  await test.step("la propietaria ve al nuevo miembro y puede gestionarlo", async () => {
    await page.reload();
    await expect(
      page
        .getByRole("region", { name: "Miembros" })
        .getByRole("button", { name: /Acciones para Beto E2E/ }),
    ).toBeVisible();
  });
});
