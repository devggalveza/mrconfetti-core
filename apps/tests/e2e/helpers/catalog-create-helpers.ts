import { expect, type Page } from "@playwright/test";

export const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1WQAAAAASUVORK5CYII=";

export function imageFile(name = "globo.png", mimeType = "image/png") {
  return {
    name,
    mimeType,
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  };
}

export async function addDraftOption(page: Page, name: string, values: string[]) {
  await page.getByRole("button", { name: "Agregar opción" }).click();
  const card = page.locator('[data-slot="draft-option"]').last();
  const nameInput = card.getByLabel("Nombre de la opción");
  await nameInput.fill(name);
  await nameInput.press("Tab");
  const valuesInput = card.getByLabel(`Valores de ${name}`);
  for (const value of values) {
    await valuesInput.fill(value);
    await valuesInput.press("Enter");
  }
}

export async function openCreateStep(page: Page, name: string, targetStep: number) {
  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill(name);
  for (let current = 1; current < targetStep; current += 1) {
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      String(current + 1),
    );
  }
}

export async function continueCreate(page: Page, times = 1) {
  for (let index = 0; index < times; index += 1) {
    const before = Number(await page.getByRole("progressbar").getAttribute("aria-valuenow"));
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      String(before + 1),
    );
  }
}
