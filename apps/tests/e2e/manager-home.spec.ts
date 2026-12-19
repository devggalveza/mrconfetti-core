import { expect, test } from "@playwright/test";

test("manager home renders its heading", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toBeVisible();
});
