import { expect, test, type Route } from "@playwright/test";

function corsHeaders(route: Route) {
  return {
    "Access-Control-Allow-Origin": route.request().headers().origin ?? "http://localhost:3002",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

async function fulfillJson(route: Route, body: unknown) {
  await route.fulfill({
    status: 200,
    headers: { ...corsHeaders(route), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("manager home renders its heading for an active member", async ({ page }) => {
  await page.route("**/api/auth/get-session", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders(route) });
      return;
    }
    await fulfillJson(route, {
      user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
      session: { id: "session-1" },
    });
  });
  await page.route("**/api/staff/me", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders(route) });
      return;
    }
    await fulfillJson(route, {
      userId: "user-1",
      roles: ["administration"],
      capabilities: ["staff:manage"],
    });
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toBeVisible();
});
