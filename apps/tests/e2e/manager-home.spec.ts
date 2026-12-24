import { expect, test, type Locator, type Route } from "@playwright/test";
import { createSeedCatalog, openCatalogApi } from "./helpers/catalog-mock";

type Rgb = [number, number, number];

function parseRgb(value: string): Rgb {
  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) {
    throw new Error(`Unsupported color value: ${value}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([red, green, blue]: Rgb) {
  function linear(channel: number) {
    const ratio = channel / 255;
    return ratio <= 0.04045 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

async function expectWhiteContrast(locator: Locator) {
  const background = await locator.evaluate((element) => window.getComputedStyle(element).backgroundColor);
  const contrast = 1.05 / (relativeLuminance(parseRgb(background)) + 0.05);
  expect(contrast).toBeGreaterThanOrEqual(4.5);
}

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

test("keeps only the brand enlarged with 16px icons and flat 36px sidebar alignment", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: [], capabilities: ["catalog:read", "stock:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const sidebar = page.locator("#manager-sidebar");
  const brand = sidebar.getByRole("link", { name: "MrConfetti" });
  const nav = sidebar.getByRole("navigation", { name: "Navegación principal" });
  const catalogLink = nav.getByRole("link", { name: "Catálogo" });
  const inventoryLink = nav.getByRole("link", { name: "Inventario" });
  const collapse = sidebar.getByRole("button", { name: "Ocultar menú lateral" });
  const logout = sidebar.getByRole("button", { name: "Cerrar sesión" });
  const profile = sidebar.getByRole("link", { name: "Mi perfil" });

  for (const item of [brand, catalogLink, inventoryLink, collapse, logout, profile]) {
    await expect(item).toHaveCSS("box-shadow", "none");
    const box = await item.boundingBox();
    expect(box?.height).toBe(36);
  }

  const logo = await brand.locator("img").boundingBox();
  expect(logo?.width).toBe(32);
  expect(logo?.height).toBe(32);
  await expect(brand).toHaveCSS("font-size", "16px");

  for (const icon of [
    catalogLink.locator("svg").first(),
    inventoryLink.locator("svg").first(),
    collapse.locator("svg").first(),
    logout.locator("svg").first(),
    profile.locator("svg").first(),
  ]) {
    const box = await icon.boundingBox();
    expect(box?.width).toBe(16);
    expect(box?.height).toBe(16);
  }
});

test("toggles the desktop sidebar and keeps navigation reachable", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["sales"],
      capabilities: ["catalog:read", "stock:read", "customers:manage"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeVisible();
  await page.getByRole("button", { name: "Ocultar menú lateral" }).click();
  await expect(nav).toBeHidden();
  await expect(page.getByRole("button", { name: "Ocultar menú lateral" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mostrar menú lateral" }).click();
  await expect(nav).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostrar menú lateral" })).toHaveCount(0);
});

test("shows catalog navigation only with the catalog capability and navigates to catalogo", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const catalogLink = nav.getByRole("link", { name: "Catálogo" });
  await expect(catalogLink).toHaveAttribute("href", "/catalogo");
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveCount(0);

  await catalogLink.click();

  await expect(page).toHaveURL(/\/catalogo$/);
  await expect(catalogLink).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Globo metálico")).toBeVisible();
});

test("shows assigned roles in Spanish in mi perfil and allows them to wrap", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["administration", "sales", "fulfillment"],
      capabilities: ["catalog:read"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const profileLink = page.getByRole("link", {
    name: "Mi perfil, Administración · Atención y ventas · Preparación y despacho",
  });
  await expect(profileLink).toHaveAttribute("href", "/perfil");
  await expect(profileLink).toContainText("Mi perfil");
  const roles = profileLink.getByText("Administración · Atención y ventas · Preparación y despacho");
  await expect(roles).toBeVisible();
  const layout = await roles.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      whiteSpace: style.whiteSpace,
      textOverflow: style.textOverflow,
    };
  });
  expect(layout.whiteSpace).toBe("normal");
  expect(layout.textOverflow).not.toBe("ellipsis");
});

test("hides catalog navigation without the catalog capability while keeping other links", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["fulfillment"], capabilities: ["stock:read"] },
  });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("shows MrConfetti branding, sidebar logo and favicon", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["administration"], capabilities: ["catalog:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  await expect(page).toHaveTitle("MrConfetti");
  const brand = page.getByRole("link", { name: "MrConfetti" });
  await expect(brand).toHaveAttribute("href", "/");
  await expect(brand).toHaveText("MrConfetti");
  const logo = brand.locator("img");
  await expect(logo).toHaveAttribute("src", "/logo-variante-1.png");
  await expect
    .poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0))
    .toBe(true);
  await expect(page.getByRole("heading", { name: "MrConfetti Manager" })).toBeVisible();
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/favicon.ico");
  const faviconResponse = await page.request.get(new URL("/favicon.ico", page.url()).toString());
  expect(faviconResponse.status()).toBe(200);
  expect((await faviconResponse.body()).byteLength).toBeGreaterThan(0);
});

test("animates desktop collapse, transfers focus and inerts hidden content", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read", "stock:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const sidebar = page.locator("#manager-sidebar");
  const layout = sidebar.locator("..");
  const hideButton = page.getByRole("button", { name: "Ocultar menú lateral" });
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  expect(await hideButton.evaluate((element) => element.tagName)).toBe("BUTTON");
  await expect(hideButton).toHaveCSS("cursor", "pointer");
  const transition = await layout.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return { property: style.transitionProperty, duration: style.transitionDuration };
  });
  expect(transition.property).toContain("grid-template-columns");
  expect(Number.parseFloat(transition.duration)).toBeGreaterThan(0);

  await hideButton.click();

  const showButton = page.getByRole("button", { name: "Mostrar menú lateral" });
  await expect(showButton).toBeFocused();
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(true);
  await expect(sidebar).toHaveAttribute("aria-hidden", "true");
  await expect(nav).toBeHidden();
  await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().width)).toBe(0);
  await expect(sidebar).toHaveCSS("visibility", "hidden");
  expect(await sidebar.locator(":scope > div").evaluate((element) => element.getBoundingClientRect().width)).toBe(256);

  await showButton.click();

  await expect(hideButton).toBeFocused();
  expect(await sidebar.evaluate((element) => (element as HTMLElement).inert)).toBe(false);
  await expect(sidebar).not.toHaveAttribute("aria-hidden", "true");
  await expect(nav).toBeVisible();
});

test("uses lighter primary hover colors on sidebar items while keeping selected primary without shadows", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["administration", "sales"],
      capabilities: ["catalog:read", "stock:read", "customers:manage"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/catalogo");

  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const catalogLink = nav.getByRole("link", { name: "Catálogo" });
  const logout = page.getByRole("button", { name: "Cerrar sesión" });
  const profile = page.getByRole("link", { name: "Mi perfil" });
  const collapse = page.getByRole("button", { name: "Ocultar menú lateral" });
  await expect(logout).toBeEnabled();
  for (const item of [catalogLink, logout, profile, collapse]) {
    await expect(item).toHaveCSS("box-shadow", "none");
  }

  await expect(catalogLink).toHaveAttribute("aria-current", "page");
  await catalogLink.hover();
  await expect(catalogLink).toHaveCSS("background-color", "rgb(90, 43, 214)");
  await expect(catalogLink).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(catalogLink.locator("svg").first()).toHaveCSS("color", "rgb(255, 255, 255)");

  const items = [
    { locator: logout, icon: logout.locator("svg").first(), cursor: "pointer" },
    { locator: profile, icon: profile.locator("svg").first(), cursor: "pointer" },
    { locator: collapse, icon: collapse.locator("svg").first(), cursor: "pointer" },
  ];
  for (const { locator, icon, cursor } of items) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(106, 71, 226)");
    await expect(locator).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(locator).toHaveCSS("cursor", cursor);
    await expect(icon).toHaveCSS("color", "rgb(255, 255, 255)");
    await expectWhiteContrast(locator);
  }
  const roleText = profile.getByText("Administración · Atención y ventas");
  await profile.hover();
  await expect(roleText).toHaveCSS("color", "rgb(255, 255, 255)");

  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  const darkCatalog = page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Catálogo" });
  const darkLogout = page.getByRole("button", { name: "Cerrar sesión" });
  const darkProfile = page.getByRole("link", { name: "Mi perfil" });
  const darkCollapse = page.getByRole("button", { name: "Ocultar menú lateral" });
  await expect(darkLogout).toBeEnabled();

  await expect(darkCatalog).toHaveAttribute("aria-current", "page");
  await darkCatalog.hover();
  await expect(darkCatalog).toHaveCSS("background-color", "rgb(115, 80, 232)");
  await expect(darkCatalog).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(darkCatalog.locator("svg").first()).toHaveCSS("color", "rgb(255, 255, 255)");

  for (const locator of [darkLogout, darkProfile, darkCollapse]) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(125, 92, 235)");
    await expect(locator).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(locator.locator("svg").first()).toHaveCSS("color", "rgb(255, 255, 255)");
    await expectWhiteContrast(locator);
  }
  await darkCollapse.hover();
  await expect(darkCollapse).toHaveCSS("cursor", "pointer");
  const darkRoleText = darkProfile.getByText("Administración · Atención y ventas");
  await darkProfile.hover();
  await expect(darkRoleText).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("respects reduced motion for desktop collapse and mobile dialog", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/catalogo");

  const sidebar = page.locator("#manager-sidebar");
  const layout = sidebar.locator("..");
  const motion = await layout.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return { duration: style.transitionDuration, delay: style.transitionDelay };
  });
  expect(motion.duration).toBe("0s");
  expect(motion.delay).toBe("0s");
  const hideButton = page.getByRole("button", { name: "Ocultar menú lateral" });
  await hideButton.click();
  const showButton = page.getByRole("button", { name: "Mostrar menú lateral" });
  await expect(showButton).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeHidden();
  await showButton.click();
  await expect(hideButton).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir menú" }).click();
  const menu = page.getByRole("dialog", { name: "Menú" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Catálogo" })).toHaveCSS("transition-duration", "0s");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});
