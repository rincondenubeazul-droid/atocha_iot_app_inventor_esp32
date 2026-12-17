import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";
import { exhaustAiCredits } from "./support/supabase";

/**
 * Phase 5 acceptance with the deterministic fake model (AI_FAKE=true in the
 * web server's environment): writing actions in the editor, the chat with
 * citations and the monthly credit limit.
 */

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Contenido de la página" });
const panelOf = (page: Page) => page.getByRole("region", { name: /Asistente de IA/ });

async function expectSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Guardado$/ })).toBeVisible({
    timeout: 15_000,
  });
}

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

test("ia: reescribir, resumir, chat con citas y límite de créditos", async ({ page }) => {
  test.setTimeout(150_000);
  await signInWithNewWorkspace(page, "ai");
  const slug = /\/w\/([a-z0-9-]+)\//.exec(page.url())![1]!;
  const editor = editorOf(page);

  await test.step("reescribir la selección desde la barra de formato", async () => {
    await page.getByRole("textbox", { name: "Título de la página" }).fill("Plan de marketing");
    await editor.click();
    await page.keyboard.type("La campaña de marzo empieza el lunes con anuncios en radio.", {
      delay: 5,
    });
    await expectSaved(page);
    await page.keyboard.press("Shift+Home");
    await page.getByRole("button", { name: /Escribir con IA/ }).click();
    await page.getByRole("menuitem", { name: "Mejorar la redacción" }).click();

    const panel = panelOf(page);
    await expect(panel).toContainText("Versión mejorada: La campaña de marzo");
    await expect(panel.getByText(/créditos?$/)).toBeVisible();
    await expectNoA11yViolations(page);
    await panel.getByRole("button", { name: "Reemplazar" }).click();
    await expect(panel).toBeHidden();
    await expect(editor).toContainText("Versión mejorada: La campaña de marzo");
  });

  await test.step("resumir la página desde el menú «/»", async () => {
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/resumir", { delay: 10 });
    await page.getByRole("option", { name: /Resumir la página/ }).click();
    const panel = panelOf(page);
    await expect(panel).toContainText("Resumen:");
    await panel.getByRole("button", { name: "Insertar debajo" }).click();
    await expect(editor).toContainText("Resumen:");
    await expectSaved(page);
  });

  await test.step("preguntar en el chat y abrir la fuente citada", async () => {
    await page.getByRole("link", { name: "Preguntar a la IA" }).click();
    await expect(page.getByRole("heading", { name: "Preguntar a la IA" })).toBeVisible();
    await expectNoA11yViolations(page);
    const question = page.getByRole("textbox", { name: "Tu pregunta" });
    await question.fill("¿Cuándo empieza la campaña de marzo?");
    await question.press("Enter");

    const answer = page.getByRole("article").last();
    await expect(answer).toContainText("Según la página «Plan de marketing» [1]", {
      timeout: 20_000,
    });
    await expect(page.getByRole("status").filter({ hasText: "Respuesta lista." })).toBeAttached();
    await expect(page.getByRole("navigation", { name: "Conversaciones" })).toContainText(
      "¿Cuándo empieza la campaña de marzo?",
    );

    // Reporting an answer stays inside the app (Google Play requirement for generative AI).
    await answer.getByRole("button", { name: "Informar de esta respuesta" }).click();
    const report = page.getByRole("dialog", { name: "Informar de una respuesta de la IA" });
    await report.getByRole("radio", { name: "Peligroso, engañoso o inapropiado" }).check();
    await report.getByRole("button", { name: "Enviar denuncia" }).click();
    await expect(report).toBeHidden();
    await expect(page.getByText("Gracias. Hemos recibido tu denuncia.")).toBeVisible();
    await answer.getByRole("link", { name: /^\[1\] ?: Plan de marketing$/ }).click();
    await expect(page.getByRole("textbox", { name: "Título de la página" })).toHaveValue(
      "Plan de marketing",
    );
  });

  await test.step("sin créditos, la IA lo explica", async () => {
    await exhaustAiCredits(slug);
    await page.getByRole("link", { name: "Preguntar a la IA" }).click();
    const question = page.getByRole("textbox", { name: "Tu pregunta" });
    await question.fill("¿Y la de abril?");
    await question.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: /créditos de IA/ })).toBeVisible();
    // The question is given back so it can be sent later.
    await expect(question).toHaveValue("¿Y la de abril?");
  });
});
