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

async function expectTextContrast(locator: Locator) {
  const colors = await locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.backgroundColor, style.color];
  });
  const values = colors.map((value) => relativeLuminance(parseRgb(value)));
  const contrast = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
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

test("keeps the brand compact with a 24px rounded mark and flat 36px sidebar alignment", async ({ page }) => {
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
  const account = sidebar.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });

  for (const item of [brand, catalogLink, inventoryLink, collapse, account]) {
    await expect(item).toHaveCSS("box-shadow", "none");
    const box = await item.boundingBox();
    expect(box?.height).toBe(36);
  }

  const logo = brand.locator("img");
  const logoBox = await logo.boundingBox();
  expect(logoBox?.width).toBe(24);
  expect(logoBox?.height).toBe(24);
  await expect(logo).toHaveCSS("border-radius", "5px");
  await expect(brand).toHaveCSS("font-size", "16px");
  await expect(brand).toHaveCSS("font-weight", "500");
  await expect(brand).toHaveCSS("column-gap", "10px");
  const content = sidebar.locator(":scope > div > div");
  await expect(content).toHaveCSS("padding-top", "20px");
  await expect(content).toHaveCSS("row-gap", "28px");
  const iconBox = await catalogLink.locator("svg").first().boundingBox();
  expect(Math.abs((logoBox?.x ?? 0) - (iconBox?.x ?? 0))).toBeLessThanOrEqual(1);
  const brandBox = await brand.boundingBox();
  const collapseBox = await collapse.boundingBox();
  expect(collapseBox?.y).toBe(brandBox?.y);

  for (const icon of [
    catalogLink.locator("svg").first(),
    inventoryLink.locator("svg").first(),
    collapse.locator("svg").first(),
    account.locator("svg").first(),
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
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();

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
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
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

test("uses neutral sidebar hover and selected colors without shadows", async ({ page }) => {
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
  const account = page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  const collapse = page.getByRole("button", { name: "Ocultar menú lateral" });
  for (const item of [catalogLink, account, collapse]) {
    await expect(item).toHaveCSS("box-shadow", "none");
  }

  await expect(catalogLink).toHaveAttribute("aria-current", "page");
  await catalogLink.hover();
  await expect(catalogLink).toHaveCSS("background-color", "rgb(232, 236, 240)");
  await expect(catalogLink).toHaveCSS("color", "rgb(28, 38, 55)");
  await expect(catalogLink.locator("svg").first()).toHaveCSS("color", "rgb(28, 38, 55)");

  const items = [
    { locator: account, icon: account.locator("svg").first(), cursor: "pointer" },
    { locator: collapse, icon: collapse.locator("svg").first(), cursor: "pointer" },
  ];
  for (const { locator, icon, cursor } of items) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(239, 242, 245)");
    await expect(locator).toHaveCSS("color", "rgb(28, 38, 55)");
    await expect(locator).toHaveCSS("cursor", cursor);
    await expect(icon).toHaveCSS("color", "rgb(28, 38, 55)");
    await expectTextContrast(locator);
  }
  await account.click();
  const accountDialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  const logout = accountDialog.getByRole("button", { name: "Cerrar sesión" });
  const profile = accountDialog.getByRole("link", { name: "Mi perfil" });
  await expect(logout).toBeEnabled();
  const popoverItems = [
    { locator: logout, icon: logout.locator("svg").first(), cursor: "pointer" },
    { locator: profile, icon: profile.locator("svg").first(), cursor: "pointer" },
  ];
  for (const { locator, icon, cursor } of popoverItems) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(239, 242, 245)");
    await expect(locator).toHaveCSS("color", "rgb(28, 38, 55)");
    await expect(locator).toHaveCSS("cursor", cursor);
    await expect(icon).toHaveCSS("color", "rgb(28, 38, 55)");
    await expectTextContrast(locator);
  }
  const roleText = profile.getByText("Administración · Atención y ventas");
  await profile.hover();
  await expect(roleText).toHaveCSS("color", "rgb(28, 38, 55)");

  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  const darkCatalog = page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Catálogo" });
  const darkAccount = page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  const darkCollapse = page.getByRole("button", { name: "Ocultar menú lateral" });

  await expect(darkCatalog).toHaveAttribute("aria-current", "page");
  await darkCatalog.hover();
  await expect(darkCatalog).toHaveCSS("background-color", "rgb(49, 54, 63)");
  await expect(darkCatalog).toHaveCSS("color", "rgb(241, 244, 248)");
  await expect(darkCatalog.locator("svg").first()).toHaveCSS("color", "rgb(241, 244, 248)");

  for (const locator of [darkAccount, darkCollapse]) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(38, 43, 51)");
    await expect(locator).toHaveCSS("color", "rgb(241, 244, 248)");
    await expect(locator.locator("svg").first()).toHaveCSS("color", "rgb(241, 244, 248)");
    await expectTextContrast(locator);
  }
  await darkCollapse.hover();
  await expect(darkCollapse).toHaveCSS("cursor", "pointer");
  await darkAccount.click();
  const darkDialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  const darkLogout = darkDialog.getByRole("button", { name: "Cerrar sesión" });
  const darkProfile = darkDialog.getByRole("link", { name: "Mi perfil" });
  await expect(darkLogout).toBeEnabled();
  for (const locator of [darkLogout, darkProfile]) {
    await locator.hover();
    await expect(locator).toHaveCSS("background-color", "rgb(38, 43, 51)");
    await expect(locator).toHaveCSS("color", "rgb(241, 244, 248)");
    await expect(locator.locator("svg").first()).toHaveCSS("color", "rgb(241, 244, 248)");
    await expectTextContrast(locator);
  }
  const darkRoleText = darkProfile.getByText("Administración · Atención y ventas");
  await darkProfile.hover();
  await expect(darkRoleText).toHaveCSS("color", "rgb(241, 244, 248)");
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

test("shows grouped preview navigation with disabled non-routed rows in development", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["catalog:read", "stock:read", "customers:manage"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav).toBeVisible();
  for (const group of ["Productos", "Comercial", "Abastecimiento", "Administración"]) {
    await expect(nav.getByText(group, { exact: true })).toBeVisible();
  }
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(5);
  await expect(links).toHaveText([
    "Catálogo",
    "Categorías",
    "Etiquetas",
    "Inventario",
    "Clientes",
  ]);
  const previewItems = nav.locator('[aria-disabled="true"]');
  await expect(previewItems).toHaveCount(9);
  expect(await previewItems.allTextContents()).toEqual([
    "Precios",
    "Cotizaciones",
    "Pedidos",
    "Ventas",
    "Compras",
    "Proveedores",
    "Personal",
    "Reportes",
    "Configuración",
  ]);
  for (const item of await previewItems.all()) {
    expect(await item.evaluate((element) => element.tagName)).toBe("SPAN");
    await expect(item).not.toHaveAttribute("href");
    await expect(item.locator("svg")).toHaveCount(1);
  }
  await expect(nav.getByText("Menú principal")).toHaveCount(0);
});

test("scrolls the long preview sidebar while keeping its footer accessible", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 500 });
  await openCatalogApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["catalog:read", "stock:read", "customers:manage"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const sidebar = page.locator("#manager-sidebar");
  await expect(sidebar).toBeVisible();
  const nav = sidebar.getByRole("navigation", { name: "Navegación principal" });
  const scroll = await nav.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
  const account = sidebar.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  await expect(account).toBeInViewport();
  await nav.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(nav.getByText("Configuración", { exact: true })).toBeInViewport();
  await expect(account).toBeInViewport();
  await account.click();
  const accountDialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  await expect(accountDialog.getByRole("link", { name: /^Mi perfil/ })).toBeInViewport();
  await expect(accountDialog.getByRole("button", { name: "Cerrar sesión" })).toBeInViewport();
});

test("keeps the navigation hidden without module capabilities in development", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["administration"], capabilities: ["staff:manage"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);
});

test("aligns the compact brand row with the mobile close control", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menú" }).click();

  const menu = page.getByRole("dialog", { name: "Menú" });
  const brand = menu.getByRole("link", { name: "MrConfetti" });
  const close = menu.getByRole("button", { name: "Cerrar menú" });
  const brandBox = await brand.boundingBox();
  const closeBox = await close.boundingBox();
  expect(closeBox?.y).toBe(brandBox?.y);
  expect(closeBox?.height).toBe(36);
  const logoBox = await brand.locator("img").boundingBox();
  expect(logoBox?.width).toBe(24);
  expect(logoBox?.height).toBe(24);
  await close.click();
  await expect(menu).toHaveCount(0);
});

test("opens the account popover from the sidebar footer with profile and logout actions", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["administration", "sales"],
      capabilities: ["catalog:read", "stock:read", "customers:manage"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  const sidebar = page.locator("#manager-sidebar");
  const trigger = sidebar.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  await expect(trigger).toBeVisible();
  const triggerBox = await trigger.boundingBox();
  expect(triggerBox?.height).toBe(36);
  await expect(trigger).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(trigger).toHaveCSS("border-top-width", "1px");
  await expect(trigger).toHaveCSS("box-shadow", "none");
  await expect(trigger.getByText("MP", { exact: true })).toBeVisible();
  const avatar = trigger.getByText("MP", { exact: true });
  const avatarBox = await avatar.boundingBox();
  expect(avatarBox?.width).toBe(20);
  expect(avatarBox?.height).toBe(20);
  await expect(avatar).toHaveCSS("border-radius", "9999px");
  await expect(avatar).toHaveCSS("background-color", "rgb(90, 43, 214)");
  await expect(trigger).toContainText("Mi perfil");
  const name = trigger.getByText("Mi perfil", { exact: true });
  await expect(name).toHaveCSS("text-overflow", "ellipsis");
  await expect(trigger.locator("svg")).toHaveCount(1);

  const dialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toHaveCount(0);

  await trigger.click();
  await expect(dialog).toBeVisible();
  const profile = dialog.getByRole("link", { name: "Mi perfil" });
  await expect(profile).toHaveAttribute("href", "/perfil");
  await expect(dialog.getByText("Administración · Atención y ventas")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox?.y).toBeLessThan(triggerBox?.y ?? 0);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(profile).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("keeps the account popover accessible inside the mobile menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
    products: createSeedCatalog(),
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menú" }).click();

  const menu = page.getByRole("dialog", { name: "Menú" });
  const trigger = menu.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Mi perfil" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(menu).toBeVisible();
  await expect(trigger).toBeFocused();
});
