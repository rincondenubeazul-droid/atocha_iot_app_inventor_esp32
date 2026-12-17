import { expect, type Page } from "@playwright/test";
import { createConfirmedUser, PASSWORD, uniqueEmail } from "./supabase";

/**
 * Creates a confirmed user, signs in, accepts the legal terms and creates a
 * workspace. Ends on the workspace's welcome page.
 */
export async function signInWithNewWorkspace(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await createConfirmedUser(email, "Editora E2E");
  await page.goto("/entrar");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL(/\/aceptar-condiciones/);
  await page.getByRole("checkbox", { name: /He leído y acepto/ }).click();
  await page.getByRole("button", { name: "Aceptar y continuar" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Nombre del espacio de trabajo").fill("Editor E2E");
  await page.getByRole("button", { name: "Crear espacio de trabajo" }).click();
  await expect(page).toHaveURL(/\/w\/[a-z0-9-]+\/p\/[0-9a-f-]{36}$/);
  return email;
}
