import { expect, test } from "@playwright/test";
import { createSeedInventory, openInventoryApi } from "./helpers/inventory-mock";

const STAFF_PROFILE = {
  userId: "user-1",
  roles: ["administration"],
  capabilities: ["catalog:read", "stock:read", "stock:manage", "customers:manage"],
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openInventoryApi(page, { profile: STAFF_PROFILE, products: createSeedInventory() });
});

test("keeps the chosen theme after reloading and navigating", async ({ page }) => {
  await page.goto("/inventario");
  const root = page.locator("html");
  const themes = page.getByRole("group", { name: "Tema" });

  await themes.getByRole("button", { name: "Oscuro" }).click();
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(themes.getByRole("button", { name: "Oscuro" })).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(themes.getByRole("button", { name: "Oscuro" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/login");
  await expect(root).toHaveClass(/\bdark\b/);

  await page.goto("/inventario");
  await themes.getByRole("button", { name: "Claro" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(root).not.toHaveClass(/\bdark\b/);
  await expect(themes.getByRole("button", { name: "Claro" })).toHaveAttribute("aria-pressed", "true");
});

test("follows the device theme when the system option is selected", async ({ page }) => {
  await page.goto("/inventario");
  const root = page.locator("html");
  const themes = page.getByRole("group", { name: "Tema" });

  await themes.getByRole("button", { name: "Oscuro" }).click();
  await themes.getByRole("button", { name: "Sistema" }).click();
  await expect(root).not.toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveClass(/\bdark\b/);
});

test("opens the navigation as a dialog on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventario");
  await expect(page.getByRole("heading", { name: "Inventario", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);

  await page.getByRole("button", { name: "Abrir menú" }).click();
  const menu = page.getByRole("dialog", { name: "Menú" });
  await expect(menu.getByRole("link", { name: "Inventario" })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await page.getByRole("button", { name: "Abrir menú" }).click();
  await menu.getByRole("link", { name: "Catálogo" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await expect(menu).toHaveCount(0);
});
