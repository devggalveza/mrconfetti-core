import { expect, test, type Page, type Route } from "@playwright/test";

type FetchLogEntry = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
  cache?: RequestCache;
  redirect?: RequestRedirect;
};

declare global {
  interface Window {
    __fetchLog?: FetchLogEntry[];
  }
}

const TOKEN = "aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1vW3xY5zA7bC9d";
const SESSION_PATH = "**/api/auth/get-session";
const ACCEPT_PATH = "**/api/staff/invitations/accept";
const VERIFIED_SESSION = {
  user: { id: "user-1", email: "invitee@example.test", emailVerified: true, name: "Persona Invitada" },
  session: { id: "session-1" },
};

function corsHeaders(route: Route) {
  return {
    "Access-Control-Allow-Origin": route.request().headers().origin ?? "http://localhost:3002",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

async function fulfillPreflight(route: Route) {
  await route.fulfill({ status: 204, headers: corsHeaders(route) });
}

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    headers: { ...corsHeaders(route), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function trackRequests(page: Page) {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.__fetchLog = [];
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      window.__fetchLog?.push({
        url,
        method,
        credentials: init?.credentials,
        cache: init?.cache,
        redirect: init?.redirect,
      });
      return originalFetch(input, init);
    };
    window.fetch = Object.assign(wrappedFetch, { preconnect: window.fetch.preconnect });
  });
}

test("strips the token, checks the session before an explicit click, and accepts once", async ({ page }) => {
  await trackRequests(page);
  const consoleMessages: string[] = [];
  page.on("console", (message) => consoleMessages.push(message.text()));
  let sessionRequests = 0;
  let acceptRequests = 0;
  let acceptBody: unknown = null;
  await page.route(SESSION_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    sessionRequests += 1;
    await fulfillJson(route, 200, VERIFIED_SESSION);
  });
  await page.route(ACCEPT_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    acceptRequests += 1;
    const rawBody = route.request().postData();
    acceptBody = rawBody ? JSON.parse(rawBody) : null;
    await fulfillJson(route, 200, { accepted: true });
  });

  await page.goto(`/invitations/accept#token=${TOKEN}`);
  const acceptButton = page.getByRole("button", { name: "Aceptar invitación" });
  await expect(acceptButton).toBeVisible();
  await expect(page).toHaveURL(/\/invitations\/accept$/);

  expect(page.url()).not.toContain(TOKEN);
  expect(sessionRequests).toBe(1);
  expect(acceptRequests).toBe(0);
  expect(await page.content()).not.toContain(TOKEN);
  expect(await page.evaluate(() => `${window.location.href}|${JSON.stringify(localStorage)}|${JSON.stringify(sessionStorage)}`)).not.toContain(TOKEN);
  expect(consoleMessages.join("\n")).not.toContain(TOKEN);

  const beforeClick = await page.evaluate(() => window.__fetchLog ?? []);
  expect(beforeClick).toEqual([
    {
      url: "http://localhost:3000/api/auth/get-session",
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    },
  ]);

  await acceptButton.click();
  await expect(page.getByRole("status")).toContainText("Invitación aceptada");
  expect(acceptRequests).toBe(1);
  expect(acceptBody).toEqual({ token: TOKEN });
  expect(page.url()).not.toContain(TOKEN);
  expect(await page.content()).not.toContain(TOKEN);

  const afterClick = await page.evaluate(() => window.__fetchLog ?? []);
  expect(afterClick).toHaveLength(2);
  expect(afterClick[1]).toEqual({
    url: "http://localhost:3000/api/staff/invitations/accept",
    method: "POST",
    credentials: "include",
    cache: undefined,
    redirect: "error",
  });
});

test("ignores duplicate clicks while acceptance is pending", async ({ page }) => {
  await trackRequests(page);
  let acceptRequests = 0;
  await page.route(SESSION_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    await fulfillJson(route, 200, VERIFIED_SESSION);
  });
  await page.route(ACCEPT_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    acceptRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await fulfillJson(route, 200, { accepted: true });
  });

  await page.goto(`/invitations/accept#token=${TOKEN}`);
  const acceptButton = page.getByRole("button", { name: "Aceptar invitación" });
  await expect(acceptButton).toBeVisible();
  await acceptButton.evaluate((button) => {
    if (button instanceof HTMLButtonElement) {
      button.click();
      button.click();
    }
  });
  await expect(page.getByRole("button", { name: "Aceptando…" })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Invitación aceptada");
  expect(acceptRequests).toBe(1);
});

for (const scenario of [
  {
    name: "a missing session",
    status: 200,
    body: null,
    expected: /iniciar sesión/i,
  },
  {
    name: "an unauthorized session response",
    status: 401,
    body: { error: "private-session-detail" },
    expected: /iniciar sesión/i,
  },
  {
    name: "an unverified email",
    status: 200,
    body: {
      user: { id: "user-1", email: "invitee@example.test", emailVerified: false, name: "Persona Invitada" },
      session: { id: "session-1" },
    },
    expected: /verificá tu correo/i,
  },
  {
    name: "an unavailable session service",
    status: 503,
    body: { error: "private-service-detail" },
    expected: /no está disponible/i,
  },
]) {
  test(`explains ${scenario.name} without posting`, async ({ page }) => {
    let acceptRequests = 0;
    await page.route(SESSION_PATH, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await fulfillPreflight(route);
        return;
      }
      await fulfillJson(route, scenario.status, scenario.body);
    });
    await page.route(ACCEPT_PATH, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await fulfillPreflight(route);
        return;
      }
      acceptRequests += 1;
      await fulfillJson(route, 200, { accepted: true });
    });

    await page.goto(`/invitations/accept#token=${TOKEN}`);
    await expect(page.getByRole("status")).toContainText(scenario.expected);
    await expect(page).toHaveURL(/\/invitations\/accept$/);
    await expect(page.getByRole("button", { name: /aceptar/i })).toHaveCount(0);
    expect(acceptRequests).toBe(0);
    expect(page.url()).not.toContain(TOKEN);
    expect(await page.content()).not.toContain(TOKEN);
    expect(await page.content()).not.toContain("private-");
  });
}

test("rejects a malformed token without calling the API", async ({ page }) => {
  let sessionRequests = 0;
  let acceptRequests = 0;
  await page.route(SESSION_PATH, async (route) => {
    sessionRequests += 1;
    await fulfillJson(route, 200, VERIFIED_SESSION);
  });
  await page.route(ACCEPT_PATH, async (route) => {
    acceptRequests += 1;
    await fulfillJson(route, 200, { accepted: true });
  });

  await page.goto("/invitations/accept#token=short-token");
  await expect(page.getByRole("status")).toContainText(/no es válido/i);
  await expect(page).toHaveURL(/\/invitations\/accept$/);
  expect(page.url()).not.toContain("short-token");
  expect(sessionRequests).toBe(0);
  expect(acceptRequests).toBe(0);
});

for (const scenario of [
  { name: "an expired or invalid invitation", status: 410, body: { error: "private-expired-detail" }, expected: /no se pudo aceptar/i },
  { name: "a non-accepted payload", status: 200, body: { accepted: false }, expected: /no se pudo aceptar/i },
  { name: "a non-200 success payload", status: 201, body: { accepted: true }, expected: /no se pudo aceptar/i },
  { name: "a redirect response", status: 302, body: null, expected: /no pudimos conectar/i },
  { name: "an unauthorized acceptance response", status: 401, body: { error: "private-auth-detail" }, expected: /iniciar sesión/i },
  { name: "a rate limited acceptance response", status: 429, body: { error: "private-rate-detail" }, expected: /no pudimos conectar/i },
  { name: "a failing acceptance service", status: 503, body: { error: "private-service-detail" }, expected: /no pudimos conectar/i },
]) {
  test(`reports ${scenario.name} without leaking details`, async ({ page }) => {
    let acceptRequests = 0;
    await page.route(SESSION_PATH, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await fulfillPreflight(route);
        return;
      }
      await fulfillJson(route, 200, VERIFIED_SESSION);
    });
    await page.route(ACCEPT_PATH, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await fulfillPreflight(route);
        return;
      }
      acceptRequests += 1;
      if (scenario.status === 302) {
        await route.fulfill({
          status: 302,
          headers: { ...corsHeaders(route), location: "http://localhost:3002/" },
        });
        return;
      }
      await fulfillJson(route, scenario.status, scenario.body);
    });

    await page.goto(`/invitations/accept#token=${TOKEN}`);
    await page.getByRole("button", { name: "Aceptar invitación" }).click();
    await expect(page.getByRole("status")).toContainText(scenario.expected);
    expect(acceptRequests).toBe(1);
    expect(await page.content()).not.toContain("private-");
    await expect(page.getByRole("button", { name: /aceptar/i })).toHaveCount(0);
  });
}

test("reports a network failure while accepting", async ({ page }) => {
  await page.route(SESSION_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    await fulfillJson(route, 200, VERIFIED_SESSION);
  });
  await page.route(ACCEPT_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    await route.abort("failed");
  });

  await page.goto(`/invitations/accept#token=${TOKEN}`);
  await page.getByRole("button", { name: "Aceptar invitación" }).click();
  await expect(page.getByRole("status")).toContainText(/no pudimos conectar/i);
});

test("stays usable on a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.route(SESSION_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    await fulfillJson(route, 200, VERIFIED_SESSION);
  });

  await page.goto(`/invitations/accept#token=${TOKEN}`);
  const acceptButton = page.getByRole("button", { name: "Aceptar invitación" });
  await expect(page.getByRole("heading", { name: "Aceptar invitación" })).toBeVisible();
  await expect(acceptButton).toBeVisible();
  const layout = await page.evaluate(() => {
    const button = document.querySelector("button");
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      buttonHeight: button ? button.getBoundingClientRect().height : 0,
    };
  });
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
  expect(layout.buttonHeight).toBeGreaterThanOrEqual(44);
  expect(page.url()).not.toContain(TOKEN);
});
