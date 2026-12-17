import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";

/** 1×1 PNG, uploaded as the page's image. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Contenido de la página" });

/** Types into the editor, one keystroke at a time (Markdown shortcuts need it). */
async function type(page: Page, text: string) {
  await page.keyboard.type(text, { delay: 10 });
}

/** Opens the "/" menu in the current empty block and picks an item. */
async function slashCommand(page: Page, query: string, item: string) {
  await type(page, `/${query}`);
  await page.getByRole("option", { name: new RegExp(item) }).click();
}

async function expectSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Guardado$/ })).toBeVisible({
    timeout: 15_000,
  });
}

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

/**
 * Phase 2 acceptance: write a page with every block type, reorder, upload an
 * image, reload and check that everything persists; export to Markdown.
 */
test("editor: todos los bloques, reordenar, imagen, persistencia y Markdown", async ({ page }) => {
  test.setTimeout(150_000);
  await signInWithNewWorkspace(page, "editor");
  const editor = editorOf(page);

  await test.step("escribir todos los tipos de bloque", async () => {
    await expect(editor).toBeVisible();
    await expectNoA11yViolations(page);
    await editor.click();
    await type(page, "Párrafo inicial");
    await page.keyboard.press("Enter");
    await type(page, "# Título uno");
    await page.keyboard.press("Enter");
    await type(page, "## Título dos");
    await page.keyboard.press("Enter");
    await type(page, "- viñeta");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await type(page, "1. numerado");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await type(page, "[] tarea hecha");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await type(page, "> una cita");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await slashCommand(page, "divisor", "Divisor");
    await slashCommand(page, "plegable", "Lista Plegable");
    await type(page, "desplegable");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await slashCommand(page, "imagen", "Imagen");
    await page.locator('.bn-panel input[type="file"]').setInputFiles({
      name: "punto.png",
      mimeType: "image/png",
      buffer: PNG,
    });
    await expect(editor.locator('[data-content-type="image"] img')).toHaveAttribute(
      "src",
      /^\/api\/files\/[0-9a-f-]{36}$/,
    );
    await page.keyboard.press("Escape");
    await editor.getByText("desplegable").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await type(page, "``` ");
    await type(page, "const x = 1;");

    // Keyboard alternative to the checkbox, which Tab does not reach.
    await editor.getByText("tarea hecha").click();
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(editor.getByRole("checkbox", { name: "tarea hecha" })).toBeChecked();
    await expectSaved(page);
  });

  await test.step("reordenar con el teclado (Ctrl+Mayús+↓)", async () => {
    await editor.getByText("Párrafo inicial").click();
    await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
    await expect(editor.locator("[data-content-type]").first()).toHaveAttribute(
      "data-content-type",
      "heading",
    );
    await expectSaved(page);
  });

  const expected = [
    "heading",
    "paragraph",
    "heading",
    "bulletListItem",
    "numberedListItem",
    "checkListItem",
    "quote",
    "divider",
    "toggleListItem",
    "codeBlock",
    "image",
  ];

  await test.step("recargar: todo persiste", async () => {
    await page.reload();
    await expect(editor).toBeVisible();
    // Empty paragraphs left by Enter are fine; the order of the real blocks must hold.
    const meaningful = await editor
      .locator("[data-content-type]")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (node) =>
              node.getAttribute("data-content-type") !== "paragraph" ||
              (node.textContent ?? "").trim() !== "",
          )
          .map((node) => node.getAttribute("data-content-type")),
      );
    expect(meaningful).toEqual(expected);
    await expect(editor.getByText("Párrafo inicial")).toBeVisible();
    await expect(editor.getByRole("checkbox", { name: "tarea hecha" })).toBeChecked();
    await expect(editor.getByText("const x = 1;")).toBeVisible();
    const image = editor.locator('[data-content-type="image"] img');
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBe(1);
    await expectNoA11yViolations(page);
  });

  await test.step("exportar a Markdown", async () => {
    await page.getByRole("button", { name: "Más acciones de la página" }).click();
    const downloading = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Exportar a Markdown" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("bienvenida.md");
    const markdown = await readFile(await download.path(), "utf8");
    expect(markdown).toMatch(/^# Bienvenida\n/);
    expect(markdown).toContain("# Título uno\n\nPárrafo inicial");
    expect(markdown).toContain("## Título dos");
    expect(markdown).toMatch(/\* viñeta/);
    expect(markdown).toContain("1. numerado");
    expect(markdown).toMatch(/\[x\] tarea hecha/);
    expect(markdown).toContain("> una cita");
    expect(markdown).toMatch(/!\[punto\.png\]\(http:\/\/[^/]+\/api\/files\/[0-9a-f-]{36}\)/);
    expect(markdown).toContain("const x = 1;");
  });
});

test("editor: subpágina, icono, portada y edición en tiempo real", async ({ page, context }) => {
  test.setTimeout(150_000);
  await signInWithNewWorkspace(page, "editor2");
  const editor = editorOf(page);
  const parentUrl = page.url();
  const title = page.getByRole("textbox", { name: "Título de la página" });

  await test.step("crear una subpágina desde el menú «/» y entrar en ella", async () => {
    await editor.click();
    await slashCommand(page, "subp", "Subpágina");
    const card = editor.locator('[data-content-type="subpage"]').getByRole("link");
    await expect(card).toHaveText("Sin título");
    await expectSaved(page);
    await card.click();
    await expect(page).not.toHaveURL(parentUrl);
    await expect(title).toHaveValue("");
    await title.fill("Hija");
    await title.press("Enter");
    await expect(
      page.getByRole("navigation", { name: "Barra lateral" }).getByRole("link", { name: "Hija" }),
    ).toBeVisible();
    await page.goto(parentUrl);
    await expect(editor.locator('[data-content-type="subpage"]').getByRole("link")).toHaveText(
      "Hija",
    );
  });

  await test.step("icono y portada", async () => {
    await title.hover();
    await page.getByRole("button", { name: "Añadir icono" }).click();
    const dialog = page.getByRole("dialog", { name: "Icono de la página" });
    await dialog.getByLabel("Buscar emoji").fill("cohete");
    await dialog.getByRole("button", { name: "cohete" }).click();
    await expect(page.getByRole("button", { name: "Cambiar icono" })).toHaveText(/🚀/);

    await page.getByRole("button", { name: "Añadir portada" }).click();
    await expect(page.getByRole("button", { name: "Quitar portada" })).toBeAttached();
    await page.reload();
    await expect(page.getByRole("button", { name: "Cambiar icono" })).toHaveText(/🚀/);
    await expect(page.getByRole("button", { name: "Quitar portada" })).toBeAttached();
    await expectNoA11yViolations(page);
  });

  await test.step("dos pestañas: los cambios llegan en tiempo real y se guardan", async () => {
    const other = await context.newPage();
    await other.goto(parentUrl);
    await expect(editorOf(other)).toBeVisible();
    // Each tab sees the other one in the presence list.
    await expect(page.getByRole("list", { name: "Personas en esta página" })).toBeVisible();
    await expect(other.getByRole("list", { name: "Personas en esta página" })).toBeVisible();

    // Focus without clicking: the subpage link sits in the middle of the editor.
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    // The last block is the subpage card: Enter adds the paragraph a moment later.
    await expect(
      editor.locator(".bn-block-outer").last().locator('[data-content-type="paragraph"]'),
    ).toBeAttached();
    await type(page, "Escrito en la primera pestaña");
    await expect(editorOf(other).getByText("Escrito en la primera pestaña")).toBeVisible();

    await editorOf(other).focus();
    await other.keyboard.press("ControlOrMeta+End");
    await other.keyboard.press("Enter");
    await type(other, "Escrito en la segunda pestaña");
    await expect(editor.getByText("Escrito en la segunda pestaña")).toBeVisible();
    await expectSaved(other);
    await other.close();

    await page.reload();
    await expect(editor.getByText("Escrito en la primera pestaña")).toBeVisible();
    await expect(editor.getByText("Escrito en la segunda pestaña")).toBeVisible();
  });
});
