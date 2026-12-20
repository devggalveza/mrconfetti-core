import { expect, test, type Page, type Route } from "@playwright/test";

type ManagerFetchLogEntry = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
  cache?: RequestCache;
  redirect?: RequestRedirect;
};

declare global {
  interface Window {
    __managerFetchLog?: ManagerFetchLogEntry[];
  }
}

type MockUser = {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
};

type MockApiOptions = {
  user: MockUser;
  signedIn?: boolean;
  password?: string;
  staffStatus?: number;
  staffBody?: unknown;
};

const ACTIVE_STAFF = {
  userId: "user-1",
  roles: ["administration"],
  capabilities: ["staff:manage", "catalog:read"],
};

const SESSION_PATH = "**/api/auth/get-session";
const SIGN_IN_PATH = "**/api/auth/sign-in/email";
const SIGN_OUT_PATH = "**/api/auth/sign-out";
const STAFF_PROFILE_PATH = "**/api/staff/me";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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
    window.__managerFetchLog = [];
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      window.__managerFetchLog?.push({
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

async function openMockApi(page: Page, options: MockApiOptions) {
  const state = {
    signedIn: options.signedIn ?? false,
    user: options.user,
  };
  const counts = {
    session: 0,
    signIn: 0,
    signOut: 0,
    staffProfile: 0,
  };

  await page.route(SESSION_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    counts.session += 1;
    if (!state.signedIn) {
      await fulfillJson(route, 200, null);
      return;
    }
    await fulfillJson(route, 200, { user: state.user, session: { id: "session-1" } });
  });

  await page.route(SIGN_IN_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    counts.signIn += 1;
    const raw = route.request().postData();
    const body: unknown = raw ? JSON.parse(raw) : null;
    const email = isRecord(body) && typeof body.email === "string" ? body.email : "";
    const password = isRecord(body) && typeof body.password === "string" ? body.password : "";
    const expectedPassword = options.password ?? "correct-password";
    if (email !== state.user.email || password !== expectedPassword) {
      await fulfillJson(route, 401, {
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
      });
      return;
    }
    state.signedIn = true;
    await fulfillJson(route, 200, {
      redirect: false,
      token: "token-1",
      user: state.user,
    });
  });

  await page.route(SIGN_OUT_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    counts.signOut += 1;
    state.signedIn = false;
    await fulfillJson(route, 200, { success: true });
  });

  await page.route(STAFF_PROFILE_PATH, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await fulfillPreflight(route);
      return;
    }
    counts.staffProfile += 1;
    if (!state.signedIn) {
      await fulfillJson(route, 401, { message: "Authentication required" });
      return;
    }
    await fulfillJson(route, options.staffStatus ?? 200, options.staffBody ?? ACTIVE_STAFF);
  });

  return { state, counts };
}

async function fetchLog(page: Page) {
  return page.evaluate(() => window.__managerFetchLog ?? []);
}

test("redirects unauthenticated manager pages to login", async ({ page }) => {
  await trackRequests(page);
  const { counts } = await openMockApi(page, {
    user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
  });

  await page.goto("/");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toHaveCount(0);
  expect(counts.staffProfile).toBe(0);
  const log = await fetchLog(page);
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/auth/get-session",
    method: "GET",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
});

test("shows a login error for a wrong password and stays on login", async ({ page }) => {
  await trackRequests(page);
  await openMockApi(page, {
    user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
  });

  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("member@example.test");
  await page.getByLabel("Contraseña").fill("wrong-password");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();

  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toHaveCount(0);
  const log = await fetchLog(page);
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/auth/sign-in/email",
    method: "POST",
    credentials: "include",
    cache: undefined,
    redirect: "error",
  });
});

test("rejects an unverified email at login and ends the session", async ({ page }) => {
  await trackRequests(page);
  const { state, counts } = await openMockApi(page, {
    user: { id: "user-1", email: "unverified@example.test", emailVerified: false, name: "Persona" },
  });

  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("unverified@example.test");
  await page.getByLabel("Contraseña").fill("correct-password");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();

  await expect(page.getByText("Verificá tu correo electrónico antes de ingresar.")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toHaveCount(0);
  expect(state.signedIn).toBe(false);
  expect(counts.signOut).toBe(1);
  const log = await fetchLog(page);
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/auth/sign-out",
    method: "POST",
    credentials: "include",
    cache: undefined,
    redirect: "error",
  });
});

test("denies an unverified session on a protected manager page", async ({ page }) => {
  await trackRequests(page);
  const { counts } = await openMockApi(page, {
    user: { id: "user-1", email: "unverified@example.test", emailVerified: false, name: "Persona" },
    signedIn: true,
  });

  await page.goto("/");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toHaveCount(0);
  expect(counts.staffProfile).toBe(0);
});

test("logs in a verified active member and reaches the manager home", async ({ page }) => {
  await trackRequests(page);
  const { state, counts } = await openMockApi(page, {
    user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
  });

  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill("member@example.test");
  await page.getByLabel("Contraseña").fill("correct-password");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  expect(state.signedIn).toBe(true);
  expect(counts.signIn).toBe(1);
  expect(counts.staffProfile).toBe(1);
  const log = await fetchLog(page);
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/auth/sign-in/email",
    method: "POST",
    credentials: "include",
    cache: undefined,
    redirect: "error",
  });
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/staff/me",
    method: "GET",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
  });
});

test("redirects a signed-in non-member to sin acceso without internal content and allows logout", async ({ page }) => {
  await trackRequests(page);
  const { state, counts } = await openMockApi(page, {
    user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
    signedIn: true,
    staffStatus: 403,
    staffBody: { message: "Permission denied" },
  });

  await page.goto("/");

  await expect(page).toHaveURL(/\/sin-acceso$/);
  await expect(page.getByRole("heading", { name: "Sin acceso" })).toBeVisible();
  await expect(page.getByText("Tu cuenta no tiene acceso a esta aplicación. Si creés que es un error, contactá a Administración.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  expect(counts.staffProfile).toBe(1);

  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sin acceso" })).toHaveCount(0);
  expect(state.signedIn).toBe(false);
  expect(counts.signOut).toBe(1);
});

test("ends the session with the logout button on the manager home", async ({ page }) => {
  await trackRequests(page);
  const { state, counts } = await openMockApi(page, {
    user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
    signedIn: true,
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  expect(state.signedIn).toBe(false);
  expect(counts.signOut).toBe(1);
  const log = await fetchLog(page);
  expect(log).toContainEqual({
    url: "http://localhost:3000/api/auth/sign-out",
    method: "POST",
    credentials: "include",
    cache: undefined,
    redirect: "error",
  });
});
