import { expect, type Locator, type Page } from "@playwright/test";

export type DetailTab = "General" | "Variantes" | "Imágenes" | "Presentaciones";

export async function openDetailTab(page: Page, tab: DetailTab) {
  const button = page.getByRole("tab", { name: tab });
  await expect(button).toBeVisible();
  if ((await button.getAttribute("aria-selected")) !== "true") {
    await button.click();
  }
  await expect(button).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: tab })).toBeVisible();
}

export function detailArticle(page: Page, hasText: string): Locator {
  return page.getByRole("article").filter({ hasText });
}

export async function openProductGeneralForm(page: Page) {
  await openDetailTab(page, "General");
  return page.getByRole("form", { name: "Datos del producto" });
}
