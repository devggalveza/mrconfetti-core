import { expect, test } from "@playwright/test";
import { createSeedCatalog, openCatalogApi } from "./helpers/catalog-mock";
import { createSeedCustomers, openCustomersApi } from "./helpers/customers-mock";
import { createSeedInventory, openInventoryApi } from "./helpers/inventory-mock";

const ADMIN = {
  roles: ["administration"],
  capabilities: ["catalog:read", "catalog:manage", "stock:read", "customers:manage", "staff:manage"],
};

const BREADCRUMB = { name: "Ruta de navegación" };
const MAIN_NAV = { name: "Navegación principal" };

async function expectHeader(
  page: import("@playwright/test").Page,
  title: string,
  titleId: string | null,
  description: string | null,
) {
  const heading = page.getByRole("heading", { level: 1, name: title });
  await expect(heading).toHaveCount(1);
  if (titleId !== null) {
    await expect(heading).toHaveAttribute("id", titleId);
  }
  if (description !== null) {
    await expect(page.getByText(description, { exact: true })).toBeVisible();
  }
  const breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb).toBeVisible();
  await expect(breadcrumb.getByRole("listitem")).not.toHaveCount(0);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(breadcrumb.getByRole("link", { name: /^Volver/ })).toHaveCount(0);
}

test("shows a breadcrumb, title and description on home and profile without leaking account data", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      userId: "private-user-id",
      roles: ["administration", "sales"],
      capabilities: ["staff:manage", "catalog:read"],
    },
    products: createSeedCatalog(),
  });

  await page.goto("/");

  await expectHeader(
    page,
    "MrConfetti Manager",
    "manager-home-title",
    "Elegí una sección del menú para gestionar la tienda.",
  );
  const homeBreadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(homeBreadcrumb.locator('[aria-current="page"]')).toHaveText("Inicio");
  await expect(homeBreadcrumb.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("navigation", MAIN_NAV)).toBeVisible();
  expect(await page.getByRole("navigation").count()).toBe(2);

  await page.goto("/perfil");

  await expectHeader(
    page,
    "Mi perfil",
    "profile-title",
    "Consultá tus datos de cuenta y perfiles asignados.",
  );
  const profileBreadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(profileBreadcrumb.locator('[aria-current="page"]')).toHaveText("Mi perfil");
  const profileHome = profileBreadcrumb.getByRole("link", { name: "Inicio" });
  await expect(profileHome).toHaveAttribute("href", "/");
  const breadcrumbText = await profileBreadcrumb.textContent();
  expect(breadcrumbText).not.toContain("member@example.test");
  expect(breadcrumbText).not.toContain("private-user-id");
  await expect(page.getByText("member@example.test")).toBeVisible();
  await expect(page.getByRole("navigation", MAIN_NAV)).toBeVisible();
});

test("shows linked breadcrumb ancestors and single headers on catalog pages", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });

  await page.goto("/catalogo");
  await expectHeader(
    page,
    "Catálogo",
    "catalog-title",
    "Consultá y gestioná los productos del catálogo.",
  );
  let breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Catálogo");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveCount(0);
  await expect(page.getByRole("navigation", MAIN_NAV)).toBeVisible();

  await page.goto("/catalogo/nuevo");
  await expectHeader(
    page,
    "Datos del producto",
    "new-product-title",
    "Ingresá el nombre con el que se identificará en el catálogo.",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Nuevo producto" })).toHaveCount(0);
  await expect(
    page.getByText("Cargá los datos y las variantes para sumarlo al catálogo."),
  ).toHaveCount(0);
  await expect(
    page.getByText("Después de crearlo podrás cargar sus variantes y presentaciones."),
  ).toHaveCount(0);
  await expect(
    page.getByText("Ingresá el nombre con el que se identificará en el catálogo."),
  ).toHaveCount(1);
  await expect(page).toHaveTitle("Nuevo producto · MrConfetti");
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Nuevo producto");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(page.getByRole("link", { name: "Volver al catálogo" })).toHaveCount(0);

  await page.goto("/catalogo/product-1");
  await expectHeader(
    page,
    "Globo metálico",
    "product-title",
    "Actualiza la información del producto en el catálogo.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Globo metálico");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(page.getByRole("link", { name: "Volver al catálogo" })).toHaveCount(0);
  const nav = page.getByRole("navigation", MAIN_NAV);
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveAttribute("aria-current", "page");
});

test("shows linked breadcrumb ancestors and single headers on inventory pages", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    products: createSeedInventory(),
  });

  await page.goto("/inventario");
  await expectHeader(
    page,
    "Inventario",
    "inventory-title",
    "Consultá existencias y movimientos por presentación.",
  );
  let breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Inventario");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");

  await page.goto("/inventario/presentation-1");
  await expectHeader(
    page,
    "Globo metálico",
    "inventory-presentation-title",
    "Consultá el stock y registrá movimientos de esta presentación.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Globo metálico");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await expect(page.getByRole("link", { name: "Volver al inventario" })).toHaveCount(0);
});

test("shows linked breadcrumb ancestors and single headers on customer pages", async ({ page }) => {
  await openCustomersApi(page, {
    profile: ADMIN,
    customers: createSeedCustomers(),
  });

  await page.goto("/clientes");
  await expectHeader(
    page,
    "Clientes",
    "customers-title",
    "Consultá y gestioná los clientes registrados.",
  );
  let breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Clientes");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");

  await page.goto("/clientes/nuevo");
  await expectHeader(
    page,
    "Nuevo cliente",
    "new-customer-title",
    "Cargá los datos para registrar un cliente nuevo.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Nuevo cliente");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clientes");
  await expect(page.getByRole("link", { name: "Volver a los clientes" })).toHaveCount(0);

  await page.goto("/clientes/customer-1");
  await expectHeader(
    page,
    "María López",
    "customer-title",
    "Consultá y editá los datos y direcciones del cliente.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("María López");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clientes");
  await expect(page.getByRole("link", { name: "Volver a los clientes" })).toHaveCount(0);
});

test("shows title, description and a link-free current breadcrumb on public pages", async ({ page }) => {
  await page.goto("/login");
  await expectHeader(
    page,
    "Iniciar sesión",
    "login-title",
    "Ingresá con tu cuenta del personal para acceder al Manager.",
  );
  let breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Iniciar sesión");
  await expect(breadcrumb.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("navigation", MAIN_NAV)).toHaveCount(0);

  await page.goto("/sin-acceso");
  await expectHeader(
    page,
    "Sin acceso",
    "no-access-title",
    "Tu cuenta no tiene acceso a esta aplicación. Si creés que es un error, contactá a Administración.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Sin acceso");
  await expect(breadcrumb.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);

  await page.goto("/invitations/accept");
  await expectHeader(
    page,
    "Aceptar invitación",
    "accept-invitation-title",
    "Confirmá tu invitación al equipo del Manager.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Aceptar invitación");
  await expect(breadcrumb.getByRole("link")).toHaveCount(0);

  await page.goto("/ruta-inexistente");
  await expectHeader(
    page,
    "Página no encontrada",
    null,
    "Revisá la dirección o volvé al inicio de la aplicación.",
  );
  breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Página no encontrada");
  await expect(breadcrumb.getByRole("link")).toHaveCount(0);
});

test("keeps long dynamic names contained in the page title and breadcrumb", async ({ page }) => {
  const longName =
    "Globo metalico gigante con confeti brillante y serpentina multicolor para celebraciones corporativas";
  const products = createSeedCatalog();
  const product = products.find(({ id }) => id === "product-1");
  if (!product) {
    throw new Error("Missing product-1 in the catalog fixture");
  }
  product.name = longName;
  await openCatalogApi(page, { profile: ADMIN, products });
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/catalogo/product-1");

  await expectHeader(
    page,
    longName,
    "product-title",
    "Actualiza la información del producto en el catálogo.",
  );
  const breadcrumb = page.getByRole("navigation", BREADCRUMB);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText(longName);
  const fits = await page.evaluate(() => {
    const title = document.getElementById("product-title");
    const current = document.querySelector(
      'nav[aria-label="Ruta de navegación"] [aria-current="page"]',
    );
    const inside = (element: Element | null) => {
      if (element === null) {
        return false;
      }
      const rect = element.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= window.innerWidth + 1;
    };
    return { title: inside(title), current: inside(current) };
  });
  expect(fits).toEqual({ title: true, current: true });
});

test("highlights the selected sidebar item with neutral colors in both themes", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    products: createSeedCatalog(),
  });
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await page.mouse.move(0, 0);
  const nav = page.getByRole("navigation", MAIN_NAV);
  const catalogLink = nav.getByRole("link", { name: "Catálogo" });
  await expect(catalogLink).toHaveAttribute("aria-current", "page");
  await expect(catalogLink).toHaveCSS("background-color", "rgb(232, 236, 240)");
  await expect(catalogLink).toHaveCSS("color", "rgb(28, 38, 55)");
  await expect(catalogLink.locator("svg").first()).toHaveCSS("color", "rgb(28, 38, 55)");

  await page.goto("/perfil");
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  await page.mouse.move(0, 0);
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  const profileLink = page.getByRole("link", { name: /^Mi perfil/ });
  await expect(profileLink).toHaveAttribute("aria-current", "page");
  await expect(profileLink).toHaveCSS("background-color", "rgb(232, 236, 240)");
  await expect(profileLink).toHaveCSS("color", "rgb(28, 38, 55)");
  await expect(profileLink.locator("svg").first()).toHaveCSS("color", "rgb(28, 38, 55)");
  await expect(profileLink.getByText("Administración")).toHaveCSS("color", "rgb(28, 38, 55)");

  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  await page.mouse.move(0, 0);
  const darkCatalog = page.getByRole("navigation", MAIN_NAV).getByRole("link", { name: "Catálogo" });
  await expect(darkCatalog).toHaveAttribute("aria-current", "page");
  await expect(darkCatalog).toHaveCSS("background-color", "rgb(49, 54, 63)");
  await expect(darkCatalog).toHaveCSS("color", "rgb(241, 244, 248)");
  await expect(darkCatalog.locator("svg").first()).toHaveCSS("color", "rgb(241, 244, 248)");

  await page.goto("/perfil");
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.mouse.move(0, 0);
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  const darkProfile = page.getByRole("link", { name: /^Mi perfil/ });
  await expect(darkProfile).toHaveAttribute("aria-current", "page");
  await expect(darkProfile).toHaveCSS("background-color", "rgb(49, 54, 63)");
  await expect(darkProfile).toHaveCSS("color", "rgb(241, 244, 248)");
  await expect(darkProfile.locator("svg").first()).toHaveCSS("color", "rgb(241, 244, 248)");
  await expect(darkProfile.getByText("Administración")).toHaveCSS("color", "rgb(241, 244, 248)");
});

async function expectFullWidthContent(page: import("@playwright/test").Page, path: string, title: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const widths = await page.locator('[data-slot="page-container"]').evaluate((container) => {
    const style = getComputedStyle(container);
    const page = container.firstElementChild!;
    return {
      container: container.getBoundingClientRect().width,
      available:
        container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      content: page.getBoundingClientRect().width,
      blocks: Array.from(page.children, (child) => child.getBoundingClientRect().width),
    };
  });
  expect(widths.container).toBe(1280);
  expect(widths.content, path).toBeCloseTo(widths.available, 0);
  expect(widths.blocks.length).toBeGreaterThan(0);
  for (const block of widths.blocks) {
    expect(block, path).toBeCloseTo(widths.available, 0);
  }
}

test("keeps every authenticated page at the full width of one shared container", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });

  await openInventoryApi(page, { profile: ADMIN, products: createSeedInventory() });
  await expectFullWidthContent(page, "/inventario", "Inventario");
  await expectFullWidthContent(page, "/inventario/presentation-1", "Globo metálico");

  await openCustomersApi(page, { profile: ADMIN, customers: createSeedCustomers() });
  await expectFullWidthContent(page, "/clientes", "Clientes");
  await expectFullWidthContent(page, "/clientes/nuevo", "Nuevo cliente");
  await expectFullWidthContent(page, "/clientes/customer-1", "María López");

  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });
  await expectFullWidthContent(page, "/", "MrConfetti Manager");
  await expectFullWidthContent(page, "/perfil", "Mi perfil");
  await expectFullWidthContent(page, "/catalogo", "Catálogo");
});

test("centers the catalog forms in a readable column", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });
  await page.goto("/catalogo/nuevo");
  await expect(page.getByRole("heading", { level: 1, name: "Datos del producto" })).toBeVisible();
  const createContainer = (await page.locator('[data-slot="page-container"]').boundingBox())!;
  const createContent = (
    await page.locator('[data-slot="page-container"] > section').boundingBox()
  )!;
  expect(createContent.width).toBeCloseTo(810, 0);
  expect(createContent.x + createContent.width / 2).toBeCloseTo(
    createContainer.x + createContainer.width / 2,
    0,
  );

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  const container = (await page.locator('[data-slot="page-container"]').boundingBox())!;
  const tablist = (await page.getByRole("tablist", { name: "Secciones del producto" }).boundingBox())!;
  expect(tablist.width).toBeCloseTo(container.width, 0);
  expect(tablist.x).toBeCloseTo(container.x, 0);
  const content = (await page.locator('[data-slot="product-general"]').boundingBox())!;
  expect(content.width).toBeCloseTo(810, 0);
  expect(content.x + content.width / 2).toBeCloseTo(container.x + container.width / 2, 0);
});

test("shows the breadcrumb only in the navbar over one shared white surface", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });
  await page.goto("/catalogo");
  const navbar = page.getByRole("banner");
  await expect(navbar.getByRole("navigation", BREADCRUMB)).toBeVisible();
  await expect(page.locator('[data-slot="page-container"]').getByRole("navigation", BREADCRUMB)).toHaveCount(0);
  for (const surface of [
    navbar,
    page.locator("#manager-sidebar > div"),
    page.locator(".manager-sidebar-layout"),
  ]) {
    await expect(surface).toHaveCSS("background-color", "rgb(255, 255, 255)");
  }
  await navbar.getByRole("link", { name: "Inicio" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "MrConfetti Manager" })).toBeVisible();
  await expect(navbar.locator('[aria-current="page"]')).toHaveText("Inicio");
});

test("keeps the catalog pagination inside the framed table", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });
  await page.goto("/catalogo");
  const frame = page.locator('[data-slot="framed-table"]');
  await expect(frame.getByRole("table")).toBeVisible();
  await expect(frame.getByRole("navigation", { name: "Paginación del catálogo" })).toBeVisible();
});

test("gives every sidebar button the same compact horizontal padding", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, products: createSeedCatalog() });
  await page.goto("/catalogo");

  const sidebar = page.locator("#manager-sidebar");
  const account = sidebar.getByRole("button", { name: "Opciones de cuenta: Mi perfil" });
  const items = [
    sidebar.getByRole("link", { name: "Catálogo" }),
    sidebar.getByRole("link", { name: "Inventario" }),
    sidebar.getByRole("link", { name: "Clientes" }),
    account,
  ];
  for (const item of items) {
    await expect(item).toHaveCSS("padding-left", "10px");
    await expect(item).toHaveCSS("padding-right", "10px");
  }
  await account.click();
  const dialog = page.getByRole("dialog", { name: "Opciones de cuenta" });
  for (const item of [
    dialog.getByRole("button", { name: "Cerrar sesión" }),
    dialog.getByRole("link", { name: /^Mi perfil/ }),
  ]) {
    await expect(item).toHaveCSS("padding-left", "10px");
    await expect(item).toHaveCSS("padding-right", "10px");
  }
});
