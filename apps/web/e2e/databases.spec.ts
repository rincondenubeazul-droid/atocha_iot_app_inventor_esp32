import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

/** A date in the current month (the calendar opens on today's month). */
function dayOfThisMonth(day: number) {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${String(day).padStart(2, "0")}`;
}

const table = (page: Page) => page.getByRole("table").first();

/** Opens a cell's editor: its accessible name starts with "<property> de «<row>»". */
const cell = (page: Page, property: string, row: string) =>
  page.getByRole("button", { name: new RegExp(`^${property} de «${row}»`) });

async function addProperty(page: Page, name: string, type: string, options: string[] = []) {
  await page.getByRole("button", { name: "Añadir propiedad" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva propiedad" });
  await dialog.getByLabel("Nombre", { exact: true }).fill(name);
  await dialog.getByLabel("Tipo").selectOption({ label: type });
  for (const option of options) {
    await dialog.getByRole("textbox", { name: "Nombre de la opción" }).last().fill(option);
    await dialog.getByRole("button", { name: "Añadir opción" }).click();
  }
  await dialog.getByRole("button", { name: "Crear" }).click();
  await expect(dialog).toBeHidden();
  await expect(table(page).getByRole("columnheader", { name: new RegExp(name) })).toBeVisible();
}

async function addRow(page: Page, title: string) {
  await page.getByRole("button", { name: "Nueva fila" }).click();
  const input = page.getByRole("textbox", { name: "Título de la fila" });
  await input.fill(title);
  await input.press("Enter");
  await expect(table(page).getByRole("rowheader", { name: new RegExp(title) })).toBeVisible();
}

/**
 * Phase 3 acceptance: create a database from the sidebar, add properties and rows,
 * filter and sort, switch to board and calendar views, and edit a row on its page.
 */
test("bases de datos: propiedades, filas, filtros, orden, tablero, calendario y fila", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithNewWorkspace(page, "databases");

  await test.step("crear la base de datos desde la barra lateral", async () => {
    const before = page.url();
    await page.getByRole("button", { name: "Añadir base de datos en Espacio de trabajo" }).click();
    await expect(page).not.toHaveURL(before);
    await expect(page.getByRole("button", { name: "Tabla", pressed: true })).toBeVisible();
    const title = page.getByRole("textbox", { name: "Título de la página" });
    await title.fill("Proyectos");
    await title.press("Tab");
    await expect(
      page
        .getByRole("navigation", { name: "Barra lateral" })
        .getByRole("link", { name: "Proyectos" }),
    ).toBeVisible();
  });

  await test.step("propiedades y filas", async () => {
    await addProperty(page, "Estado", "Selección", ["Pendiente", "Hecho"]);
    await addProperty(page, "Puntos", "Número");
    await addProperty(page, "Entrega", "Fecha");

    await addRow(page, "Diseño");
    await addRow(page, "Backend");
    await addRow(page, "Pruebas");
    await expect(page.getByText("3 filas")).toBeVisible();

    const points = { Diseño: "5", Backend: "8", Pruebas: "2" };
    for (const [row, value] of Object.entries(points)) {
      await cell(page, "Puntos", row).click();
      const input = page.getByRole("textbox", { name: "Puntos" });
      await input.fill(value);
      await input.press("Enter");
      await expect(cell(page, "Puntos", row)).toContainText(value);
    }
    for (const row of ["Diseño", "Pruebas"]) {
      await cell(page, "Estado", row).click();
      await page.getByRole("button", { name: "Hecho", exact: true }).click();
      await expect(cell(page, "Estado", row)).toContainText("Hecho");
    }
    await cell(page, "Estado", "Backend").click();
    await page.getByRole("button", { name: "Pendiente", exact: true }).click();
    await expect(cell(page, "Estado", "Backend")).toContainText("Pendiente");

    await cell(page, "Entrega", "Diseño").click();
    await page.getByLabel("Inicio").fill(dayOfThisMonth(12));
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(cell(page, "Entrega", "Diseño")).not.toContainText("Vacío");

    await expectNoA11yViolations(page);
  });

  await test.step("filtrar, buscar y ordenar", async () => {
    await page.getByRole("button", { name: "Filtrar" }).click();
    const filters = page.getByRole("dialog", { name: "Filtros de la vista" });
    await filters.getByRole("button", { name: "Añadir filtro" }).click();
    await filters.getByLabel("Propiedad").selectOption({ label: "Estado" });
    await filters.getByLabel("Valor").selectOption({ label: "Hecho" });
    await expect(page.getByText("2 filas")).toBeVisible();
    await expect(table(page).getByRole("rowheader", { name: /Backend/ })).toBeHidden();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");

    await page.getByRole("searchbox", { name: "Buscar por título" }).fill("dise");
    await expect(page.getByText("1 fila", { exact: true })).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar por título" }).fill("");

    await page.getByRole("button", { name: "1 filtro" }).click();
    await page
      .getByRole("dialog", { name: "Filtros de la vista" })
      .getByRole("button", { name: "Quitar filtro" })
      .click();
    await page.keyboard.press("Escape");
    await expect(page.getByText("3 filas")).toBeVisible();

    await page.getByRole("button", { name: "Ordenar" }).click();
    const sorts = page.getByRole("dialog", { name: "Orden de la vista" });
    await sorts.getByRole("button", { name: "Añadir orden" }).click();
    await sorts.getByLabel("Propiedad").selectOption({ label: "Puntos" });
    await sorts.getByLabel("Dirección").selectOption({ label: "Descendente" });
    await page.keyboard.press("Escape");
    await expect(table(page).getByRole("rowheader")).toHaveText([/Backend/, /Diseño/, /Pruebas/]);
  });

  await test.step("vista de tablero: mover una tarjeta con el teclado", async () => {
    await page.getByRole("button", { name: "Añadir vista" }).click();
    await page.getByRole("menuitem", { name: "Tablero" }).click();
    await expect(page.getByRole("button", { name: "Tablero", pressed: true })).toBeVisible();
    const done = page.getByRole("region", { name: /^Hecho/ });
    const pending = page.getByRole("region", { name: /^Pendiente/ });
    await expect(done.getByRole("link", { name: "Diseño" })).toBeVisible();
    await expect(pending.getByRole("link", { name: "Backend" })).toBeVisible();

    await page.getByRole("button", { name: "Acciones de «Backend»" }).click();
    await page.getByRole("menuitemradio", { name: "Hecho" }).click();
    await expect(done.getByRole("link", { name: "Backend" })).toBeVisible();
    await expect(pending.getByRole("link", { name: "Backend" })).toBeHidden();
    await expectNoA11yViolations(page);
  });

  await test.step("vista de calendario", async () => {
    await page.getByRole("button", { name: "Añadir vista" }).click();
    await page.getByRole("menuitem", { name: "Calendario" }).click();
    await expect(page.getByRole("button", { name: "Calendario", pressed: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Diseño" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  await test.step("página de la fila con sus propiedades", async () => {
    await page.getByRole("link", { name: "Diseño" }).click();
    const panel = page.getByRole("region", { name: "Propiedades de la fila" });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: /^Estado de «Diseño»/ })).toContainText("Hecho");
    await panel.getByRole("button", { name: /^Puntos de «Diseño»/ }).click();
    const input = page.getByRole("textbox", { name: "Puntos" });
    await input.fill("13");
    await input.press("Enter");
    await expect(panel.getByRole("button", { name: /^Puntos de «Diseño»/ })).toContainText("13");
    await expectNoA11yViolations(page);

    // The value is stored: the database shows it after navigating back.
    await page.goBack();
    await page.getByRole("button", { name: "Tabla" }).click();
    await expect(cell(page, "Puntos", "Diseño")).toContainText("13");
  });
});
