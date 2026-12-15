import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { expectNoA11yViolations, prepareContext } from "./support/browser";
import { signInWithNewWorkspace } from "./support/session";

/** Phase 7 acceptance: RGPD export (ZIP) and account deletion. */

test.beforeEach(async ({ context }) => {
  await prepareContext(context);
});

test("cuenta: exportar mis datos y eliminar la cuenta", async ({ page }) => {
  test.setTimeout(120_000);
  const email = await signInWithNewWorkspace(page, "account");

  await test.step("escribir una página", async () => {
    await page.getByRole("textbox", { name: "Título de la página" }).fill("Receta de pan");
    const editor = page.getByRole("textbox", { name: "Contenido de la página" });
    await editor.click();
    await page.keyboard.type("Harina, agua y **sal**", { delay: 5 });
    await expect(page.getByRole("status").filter({ hasText: /^Guardado$/ })).toBeVisible({
      timeout: 15_000,
    });
  });

  await test.step("descargar el ZIP", async () => {
    await page.goto("/cuenta");
    await expectNoA11yViolations(page);
    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: "Descargar mis datos (ZIP)" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const files = unzipSync(new Uint8Array(readFileSync((await download.path())!)));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(["LEEME.txt", "Cuenta/perfil.json", "Cuenta/comentarios.json"]),
    );
    const profile = JSON.parse(strFromU8(files["Cuenta/perfil.json"]!)) as {
      profile: { email: string };
    };
    expect(profile.profile.email).toBe(email);
    const recipe = files["Editor E2E/Espacio de trabajo/Receta de pan.md"];
    expect(recipe, Object.keys(files).join("\n")).toBeTruthy();
    expect(strFromU8(recipe!)).toContain("# Receta de pan");
    expect(strFromU8(recipe!)).toContain("Harina, agua y **sal**");
  });

  await test.step("eliminar la cuenta", async () => {
    const remove = page.getByRole("button", { name: "Eliminar mi cuenta para siempre" });
    await expect(remove).toBeDisabled();
    await page.getByLabel(/Escribe tu correo/).fill(email.toUpperCase());
    await remove.click();
    await expect(page.getByRole("heading", { name: "Tu cuenta se ha eliminado" })).toBeVisible();

    await page.goto("/cuenta");
    await expect(page).toHaveURL(/\/entrar/);
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill("Contrasena-e2e-2026!");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
  });
});
