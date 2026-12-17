import { type Browser, expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";
import { createConfirmedUser, PASSWORD, uniqueEmail } from "./support/supabase";

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Contenido de la página" });
/** Without edit access the content is not editable: a document, not a textbox. */
const readOnlyContentOf = (page: Page) =>
  page.getByRole("document", { name: "Contenido de la página" });

async function expectSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Guardado$/ })).toBeVisible({
    timeout: 15_000,
  });
}

/** A separate browser (its own cookies) with the cookie choice already made. */
async function newVisitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await prepareContext(context);
  return context.newPage();
}

/**
 * Opens `url` signed out, signs in as a new confirmed user and accepts the
 * legal terms; the app then continues to `url`.
 */
async function signInAsGuest(page: Page, url: string, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await createConfirmedUser(email, `Invitada ${label}`);
  await page.goto(url);
  await expect(page).toHaveURL(/\/entrar\?next=/);
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/aceptar-condiciones/);
  await page.getByRole("checkbox", { name: /He leído y acepto/ }).click();
  await page.getByRole("button", { name: "Aceptar y continuar" }).click();
  return email;
}

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

/**
 * Phase 4 acceptance: share by email (read only), invite link (can comment),
 * comment threads between the owner and a guest, and a page published on the web.
 */
test("compartir: invitado de solo lectura, enlace con comentarios y página publicada", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signInWithNewWorkspace(page, "share-owner");
  const pageId = /\/p\/([0-9a-f-]{36})$/.exec(page.url())![1];
  const title = page.getByRole("textbox", { name: "Título de la página" });
  await title.fill("Plan compartido");
  await title.press("Enter");
  const editor = editorOf(page);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Texto que verán los invitados", { delay: 10 });
  await expectSaved(page);

  const shareDialog = page.getByRole("dialog", { name: "Compartir la página" });
  const openShare = async () => {
    await page.getByRole("button", { name: "Compartir" }).click();
    await expect(shareDialog).toBeVisible();
  };

  const reader = await newVisitor(browser);
  const readerEmail = uniqueEmail("share-reader");

  await test.step("invitar por correo con «Puede ver»", async () => {
    await createConfirmedUser(readerEmail, "Lectora E2E");
    await openShare();
    await shareDialog.getByLabel("Invitar por correo electrónico").fill(readerEmail);
    await shareDialog.getByRole("button", { name: "Invitar" }).click();
    await expect(page.getByText(`Se ha compartido la página con ${readerEmail}.`)).toBeVisible();
    await expect(shareDialog.getByLabel("Acceso de Lectora E2E")).toHaveValue("view");
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
  });

  await test.step("la invitada de solo lectura abre la página", async () => {
    // Locally there is no RESEND_API_KEY, so the email is not sent: open the
    // page it links to directly.
    await reader.goto(`/p/${pageId}`);
    await expect(reader).toHaveURL(/\/entrar\?next=/);
    await reader.getByLabel("Correo electrónico").fill(readerEmail);
    await reader.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await reader.getByRole("button", { name: "Entrar" }).click();
    await reader.getByRole("checkbox", { name: /He leído y acepto/ }).click();
    await reader.getByRole("button", { name: "Aceptar y continuar" }).click();
    await expect(reader).toHaveURL(new RegExp(`/p/${pageId}$`));

    await expect(readOnlyContentOf(reader)).toContainText("Texto que verán los invitados");
    await expect(editorOf(reader)).toHaveCount(0);
    await expect(reader.getByRole("textbox", { name: "Título de la página" })).not.toBeEditable();
    await expect(reader.getByRole("button", { name: "Compartir" })).toHaveCount(0);

    await reader.getByRole("button", { name: "Comentarios" }).click();
    await expect(
      reader.getByText("Puedes leer los comentarios, pero no añadir nuevos."),
    ).toBeVisible();
    await reader.getByRole("button", { name: "Cerrar comentarios" }).click();

    await reader
      .getByRole("navigation", { name: "Barra lateral" })
      .getByRole("link", { name: "Compartido conmigo" })
      .click();
    await expect(reader).toHaveURL(/\/compartido$/);
    await expect(
      reader.getByRole("main").getByRole("link", { name: "Plan compartido En Editor E2E" }),
    ).toBeVisible();
    await expectNoA11yViolations(reader);
  });

  let inviteUrl = "";
  await test.step("crear un enlace de invitación con «Puede comentar»", async () => {
    await openShare();
    await shareDialog.getByLabel("Nivel de acceso del nuevo enlace").selectOption("comment");
    await shareDialog.getByRole("button", { name: "Crear enlace" }).click();
    const field = shareDialog.getByRole("textbox", {
      name: "Enlace con acceso «Puede comentar»",
    });
    await expect(field).toHaveValue(/\/s\/[A-Za-z0-9_-]+$/);
    inviteUrl = await field.inputValue();
    await page.keyboard.press("Escape");
  });

  const commenter = await newVisitor(browser);
  await test.step("otra invitada canjea el enlace y comenta", async () => {
    await signInAsGuest(commenter, inviteUrl, "share-commenter");
    await expect(commenter).toHaveURL(/\/s\/[A-Za-z0-9_-]+$/);
    await expect(
      commenter.getByRole("heading", { name: "Te han invitado a una página" }),
    ).toBeVisible();
    await expectNoA11yViolations(commenter);
    await commenter.getByRole("button", { name: "Abrir la página" }).click();
    await expect(commenter).toHaveURL(new RegExp(`/p/${pageId}$`));
    await expect(readOnlyContentOf(commenter)).toContainText("Texto que verán los invitados");

    await commenter.getByRole("button", { name: "Comentarios" }).click();
    await commenter
      .getByRole("textbox", { name: "Escribe un comentario" })
      .fill("¿Revisamos esto?");
    await commenter.getByRole("button", { name: "Comentar", exact: true }).click();
    await expect(
      commenter.getByRole("article").filter({ hasText: "¿Revisamos esto?" }),
    ).toBeVisible();
  });

  await test.step("la propietaria ve el comentario, responde, reacciona y lo resuelve", async () => {
    await page.getByRole("button", { name: "Comentarios" }).click();
    const panel = page.getByRole("complementary", { name: "Comentarios de la página" });
    const thread = panel.getByRole("article").filter({ hasText: "¿Revisamos esto?" });
    await expect(thread).toBeVisible();
    await thread.getByRole("button", { name: "Responder" }).click();
    await thread.getByRole("textbox", { name: "Escribe una respuesta" }).fill("Sí, mañana.");
    await thread.getByRole("button", { name: "Responder" }).click();
    await expect(thread.getByText("Sí, mañana.")).toBeVisible();

    await thread.getByRole("button", { name: "Añadir reacción" }).first().click();
    await page.getByRole("button", { name: "Reaccionar con 👍" }).click();
    await expect(
      thread.getByRole("button", { name: /personas reaccionaron con 👍/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expectNoA11yViolations(page);

    // The guest sees the reply without reloading (Realtime).
    await expect(commenter.getByText("Sí, mañana.")).toBeVisible();

    await thread.getByRole("button", { name: "Resolver" }).click();
    await expect(thread).toHaveCount(0);
    await panel.getByRole("button", { name: "Mostrar 1 resuelto" }).click();
    await expect(thread.getByText(/^Resuelto por/)).toBeVisible();
    await panel.getByRole("button", { name: "Cerrar comentarios" }).click();
  });

  await test.step("publicar en la web y abrirla sin sesión", async () => {
    await openShare();
    await shareDialog.getByRole("checkbox", { name: "Publicar esta página en la web" }).click();
    const field = shareDialog.getByRole("textbox", { name: "Enlace público" });
    await expect(field).toHaveValue(/\/s\/[A-Za-z0-9_-]+$/);
    const publicUrl = await field.inputValue();
    await page.keyboard.press("Escape");

    const anonymous = await newVisitor(browser);
    await anonymous.goto(publicUrl);
    await expect(
      anonymous.getByRole("heading", { level: 1, name: "Plan compartido" }),
    ).toBeVisible();
    await expect(anonymous.getByText("Texto que verán los invitados")).toBeVisible();
    await expect(anonymous.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expectNoA11yViolations(anonymous);

    // Anyone can report a published page (Google Play requirement).
    await anonymous.getByRole("button", { name: "Denunciar esta página" }).click();
    const report = anonymous.getByRole("dialog", { name: "Denunciar esta página" });
    await report.getByRole("button", { name: "Enviar denuncia" }).click();
    await expect(report.getByRole("alert")).toHaveText("Elige un motivo.");
    await expectNoA11yViolations(anonymous);
    await report.getByRole("radio", { name: "Spam o fraude" }).check();
    await report.getByRole("textbox", { name: "Detalles (opcional)" }).fill("Prueba E2E");
    await report.getByRole("button", { name: "Enviar denuncia" }).click();
    await expect(report).toBeHidden();
    await expect(anonymous.getByText("Gracias. Hemos recibido tu denuncia.")).toBeVisible();

    // Unpublishing takes the page down at once.
    await openShare();
    await shareDialog.getByRole("checkbox", { name: "Publicar esta página en la web" }).click();
    await expect(shareDialog.getByRole("textbox", { name: "Enlace público" })).toHaveCount(0);
    await anonymous.reload();
    await expect(anonymous).toHaveURL(/\/entrar\?next=/);
  });
});
