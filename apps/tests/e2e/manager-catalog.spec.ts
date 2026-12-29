import { expect, test, type Page } from "@playwright/test";
import { detailArticle, openDetailTab } from "./helpers/catalog-detail";
import {
  createSeedCatalog,
  openCatalogApi,
  type MockCatalogFailure,
  type MockProfile,
} from "./helpers/catalog-mock";

const ADMIN: MockProfile = {
  roles: ["administration"],
  capabilities: [
    "staff:manage",
    "staff:invite",
    "permissions:manage",
    "prices:manage",
    "costs:read",
    "catalog:read",
    "catalog:manage",
    "stock:read",
    "stock:manage",
    "customers:manage",
    "orders:manage",
    "preparation:read",
    "dispatch:read",
  ],
};

const SALES: MockProfile = {
  roles: ["sales"],
  capabilities: ["catalog:read", "stock:read", "customers:manage", "orders:manage"],
};

const FULFILLMENT: MockProfile = {
  roles: ["fulfillment"],
  capabilities: ["preparation:read", "dispatch:read"],
};

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function openCreatePreview(page: Page, name: string) {
  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill(name);
  for (let step = 1; step < 5; step += 1) {
    await page.getByRole("button", { name: "Continuar" }).click();
  }
}

async function openProductEditor(page: Page) {
  await openDetailTab(page, "General");
  return page.getByRole("form", { name: "Datos del producto" });
}

function variantRow(page: Page, hasText: string) {
  return detailArticle(page, hasText);
}

async function openAddVariant(page: Page) {
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await openDetailTab(page, "Variantes");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  return page.getByRole("dialog").getByRole("form", { name: "Agregar variante" });
}

async function openAddPresentation(page: Page, hasText: string) {
  await openDetailTab(page, "Presentaciones");
  await variantRow(page, hasText).getByRole("button", { name: "Agregar presentación" }).click();
  return page.getByRole("dialog").getByRole("form", { name: /^Agregar presentación para variante/ });
}

function seedVariantRow(page: Page) {
  return variantRow(page, "Talla: #5");
}

async function openVariantEditor(page: Page) {
  await openDetailTab(page, "Variantes");
  const card = seedVariantRow(page);
  await card.getByRole("button", { name: "Editar variante" }).click();
  return page.getByRole("dialog").getByRole("form", { name: "Editar variante" });
}

function seedPresentationItem(page: Page) {
  return page.locator("li", { hasText: "Empaque cerrado" });
}

async function openPresentationEditor(page: Page) {
  await openDetailTab(page, "Presentaciones");
  const item = seedPresentationItem(page);
  await item.getByRole("button", { name: "Editar presentación" }).click();
  return page.getByRole("dialog").getByRole("form", { name: "Editar presentación" });
}

type ArchiveTarget = "product" | "variant" | "presentation";
type ArchiveAction = "archive" | "unarchive";

const ARCHIVE_TARGETS: Record<
  ArchiveTarget,
  {
    archiveButton: string;
    unarchiveButton: string;
    archiveQuestion: string;
    unarchiveQuestion: string;
    archiveForbidden: string;
    unarchiveForbidden: string;
    archiveUncertain: string;
    unarchiveUncertain: string;
    archiveMarker: string;
    unarchiveMarker: string;
  }
> = {
  product: {
    archiveButton: "Archivar producto",
    unarchiveButton: "Desarchivar producto",
    archiveQuestion: "¿Archivar este producto?",
    unarchiveQuestion: "¿Desarchivar este producto?",
    archiveForbidden: "No tenés permiso para archivar productos.",
    unarchiveForbidden: "No tenés permiso para desarchivar productos.",
    archiveUncertain:
      "No pudimos confirmar si el producto quedó archivado. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si el producto quedó desarchivado. Reintentá; la operación es segura de repetir.",
    archiveMarker: "Este producto está archivado y es de solo lectura.",
    unarchiveMarker: "Actualizar",
  },
  variant: {
    archiveButton: "Archivar variante",
    unarchiveButton: "Desarchivar variante",
    archiveQuestion: "¿Archivar esta variante?",
    unarchiveQuestion: "¿Desarchivar esta variante?",
    archiveForbidden: "No tenés permiso para archivar variantes.",
    unarchiveForbidden: "No tenés permiso para desarchivar variantes.",
    archiveUncertain:
      "No pudimos confirmar si la variante quedó archivada. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si la variante quedó desarchivada. Reintentá; la operación es segura de repetir.",
    archiveMarker: "Variante archivada",
    unarchiveMarker: "Editar variante",
  },
  presentation: {
    archiveButton: "Archivar presentación",
    unarchiveButton: "Desarchivar presentación",
    archiveQuestion: "¿Archivar esta presentación?",
    unarchiveQuestion: "¿Desarchivar esta presentación?",
    archiveForbidden: "No tenés permiso para archivar presentaciones.",
    unarchiveForbidden: "No tenés permiso para desarchivar presentaciones.",
    archiveUncertain:
      "No pudimos confirmar si la presentación quedó archivada. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si la presentación quedó desarchivada. Reintentá; la operación es segura de repetir.",
    archiveMarker: "Presentación archivada",
    unarchiveMarker: "Editar presentación",
  },
};

function seedForArchive(target: ArchiveTarget, action: ArchiveAction) {
  const products = createSeedCatalog();
  if (action === "archive") {
    return products;
  }
  const product = products[0];
  if (!product) {
    return products;
  }
  if (target === "product") {
    product.archivedAt = 1500;
    return products;
  }
  const variant = product.variants[0];
  if (!variant) {
    return products;
  }
  if (target === "variant") {
    variant.archivedAt = 1500;
    return products;
  }
  const presentation = variant.presentations[0];
  if (presentation) {
    presentation.archivedAt = 1500;
  }
  return products;
}

function ownArchivedAt(
  products: ReturnType<typeof createSeedCatalog>,
  target: ArchiveTarget,
): number | null {
  const product = products[0];
  if (target === "product") {
    return product?.archivedAt ?? null;
  }
  const variant = product?.variants[0];
  if (target === "variant") {
    return variant?.archivedAt ?? null;
  }
  return variant?.presentations[0]?.archivedAt ?? null;
}

function archiveFailureOptions(action: ArchiveAction, failures: MockCatalogFailure[]) {
  return action === "archive" ? { archiveFailures: failures } : { unarchiveFailures: failures };
}

async function triggerArchive(page: Page, target: ArchiveTarget, action: ArchiveAction) {
  if (target === "product") {
    await openDetailTab(page, "General");
    await page.getByLabel("Estado").selectOption(action === "archive" ? "archived" : "active");
    return;
  }
  await openDetailTab(page, target === "variant" ? "Variantes" : "Presentaciones");
  const copy = ARCHIVE_TARGETS[target];
  await page
    .getByRole("button", { name: action === "archive" ? copy.archiveButton : copy.unarchiveButton })
    .click();
}

function listingSeed() {
  const products = createSeedCatalog();
  products.push(
    {
      id: "product-2",
      name: "Serpentina verde",
      variantAttributes: [],
      archivedAt: null,
      createdAt: 2000,
      updatedAt: 2000,
      variants: [],
    },
    {
      id: "product-3",
      name: "Producto archivado",
      variantAttributes: [],
      archivedAt: 1500,
      createdAt: 3000,
      updatedAt: 3000,
      variants: [],
    },
  );
  return products;
}

function manyProducts(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return {
      id: `product-${number}`,
      name: `Producto ${number}`,
      variantAttributes: [],
      archivedAt: null,
      createdAt: 1000 + number,
      updatedAt: 1000 + number,
      variants: [],
    };
  });
}

async function catalogListRequests(page: Page) {
  const log = await page.evaluate(() => window.__catalogFetchLog ?? []);
  return log.filter((entry) => {
    if (entry.method !== "GET") {
      return false;
    }
    return new URL(entry.url).pathname === "/api/catalog/products";
  });
}

type CatalogGeometry = {
  headers: { label: string; x: number; width: number }[];
  tableHeight: number;
  navY: number;
};

async function catalogGeometry(page: Page): Promise<CatalogGeometry> {
  return page.evaluate(() => {
    const frame = document.querySelector('[data-slot="framed-table"]');
    const table = frame?.querySelector("table");
    const nav = frame?.querySelector('nav[aria-label="Paginación del catálogo"]');
    const headers = [...(frame?.querySelectorAll("thead th") ?? [])].map((header) => {
      const rect = header.getBoundingClientRect();
      return { label: header.textContent?.trim() ?? "", x: rect.x, width: rect.width };
    });
    return {
      headers,
      tableHeight: table?.getBoundingClientRect().height ?? 0,
      navY: nav?.getBoundingClientRect().y ?? 0,
    };
  });
}

function expectCatalogGeometryToStayStable(before: CatalogGeometry, after: CatalogGeometry) {
  expect(after.headers.map(({ label }) => label)).toEqual(before.headers.map(({ label }) => label));
  expect(after.headers).toHaveLength(before.headers.length);
  for (let index = 0; index < before.headers.length; index += 1) {
    const beforeHeader = before.headers[index]!;
    const afterHeader = after.headers[index]!;
    expect(Math.abs(afterHeader.x - beforeHeader.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterHeader.width - beforeHeader.width)).toBeLessThanOrEqual(1);
  }
  expect(Math.abs(after.tableHeight - before.tableHeight)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.navY - before.navY)).toBeLessThanOrEqual(1);
}

async function patchBodies(page: Page): Promise<unknown[]> {
  const log = await page.evaluate(() => window.__catalogFetchLog ?? []);
  return log
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/presentations/"))
    .map((entry) => (entry.body ? JSON.parse(entry.body) : null));
}

test("shows catalog navigation only for capabilities and keeps profile and sign-out reachable", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clientes");
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("hides catalog navigation for fulfillment and shows a clear denial on direct catalog access", async ({ page }) => {
  await openCatalogApi(page, { profile: FULFILLMENT });

  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveCount(0);

  await page.goto("/catalogo");
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar el catálogo." })).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
});

test("lists products for sales without cost or manage actions", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo");

  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveCount(0);
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  const log = await api.fetchLog();
  expect(log).toContainEqual(
    expect.objectContaining({
      url: expect.stringContaining("/api/catalog/products"),
      method: "GET",
      credentials: "include",
    }),
  );
});

test("lists products for administration and shows the create action", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo");

  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveAttribute("href", "/catalogo/nuevo");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
});

test("aligns catalog list header, filters, columns and pagination with the reference layout", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, products: listingSeed() });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();

  const section = page.locator('section[aria-labelledby="catalog-title"]');
  const header = section.locator(":scope > div").first();
  await expect(header).toHaveCSS("border-bottom-width", "0px");

  const searchBox = (await page.getByLabel("Buscar producto o atributo").boundingBox())!;
  const createBox = (await page.getByRole("link", { name: "Nuevo producto" }).boundingBox())!;
  expect(
    Math.abs(searchBox.y + searchBox.height / 2 - (createBox.y + createBox.height / 2)),
  ).toBeLessThanOrEqual(2);

  const framed = page.locator('[data-slot="framed-table"]');
  const region = page.getByRole("region", { name: "Productos del catálogo" });
  const regionBox = (await region.boundingBox())!;
  expect(createBox.x + createBox.width).toBeCloseTo(regionBox.x + regionBox.width, 0);

  await expect(framed).toHaveCSS("border-top-width", "0px");
  await expect(region).toHaveCSS("border-top-width", "1px");
  await expect(page.getByRole("columnheader", { name: "Variantes" })).toHaveCSS(
    "text-align",
    "center",
  );
  await expect(page.getByRole("columnheader", { name: "Presentaciones" })).toHaveCSS(
    "text-align",
    "center",
  );
  await expect(page.getByRole("columnheader", { name: "Estado" })).toHaveCSS(
    "text-align",
    "center",
  );

  const tableHeader = framed.locator("thead");
  const headerStyle = await tableHeader.evaluate((element) => {
    const header = getComputedStyle(element);
    const label = element.querySelector("th");
    return {
      background: header.backgroundColor,
      weight: label === null ? "0" : getComputedStyle(label).fontWeight,
    };
  });
  expect(headerStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(headerStyle.background).not.toBe("rgb(255, 255, 255)");
  expect(Number(headerStyle.weight)).toBeGreaterThanOrEqual(600);

  const columnWidths = await page.getByRole("table").evaluate((table) => {
    const headers = [...table.querySelectorAll("thead th")];
    return {
      product: headers[0]?.getBoundingClientRect().width ?? 0,
      total: table.getBoundingClientRect().width,
    };
  });
  expect(columnWidths.product / columnWidths.total).toBeGreaterThan(0.45);
  expect(columnWidths.product / columnWidths.total).toBeLessThan(0.55);

  const row = page.getByRole("row").filter({ hasText: "Globo metálico" });
  await expect(row.locator("td").nth(0)).toHaveCSS("text-align", "center");
  await expect(row.locator("td").nth(1)).toHaveCSS("text-align", "center");
  await expect(row.locator("td").nth(2)).toHaveCSS("text-align", "center");

  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  const previous = nav.getByRole("button", { name: "Anterior" });
  const next = nav.getByRole("button", { name: "Siguiente" });
  await expect(previous.locator("svg")).toBeVisible();
  await expect(next.locator("svg")).toBeVisible();
  expect((await previous.textContent())?.trim()).toBe("");
  expect((await next.textContent())?.trim()).toBe("");

  const frameFooter = framed.locator(":scope > div").last();
  await expect(frameFooter).toHaveCSS("border-top-width", "0px");
  const navBox = (await nav.boundingBox())!;
  const sizeSelect = page.getByLabel("Productos por página");
  const sizeBox = (await sizeSelect.boundingBox())!;
  expect(navBox.y).toBeGreaterThanOrEqual(regionBox.y + regionBox.height);
  expect(Math.abs(navBox.y + navBox.height / 2 - (sizeBox.y + sizeBox.height / 2))).toBeLessThanOrEqual(2);
  expect(sizeBox.x + sizeBox.width).toBeCloseTo(regionBox.x + regionBox.width, 0);
  expect(navBox.x).toBeCloseTo(regionBox.x, 0);
});

test("renders the empty catalog inside the framed table", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, products: [] });

  await page.goto("/catalogo");

  const framed = page.locator('[data-slot="framed-table"]');
  await expect(framed).toBeVisible();
  const table = framed.getByRole("table");
  await expect(table).toBeVisible();
  await expect(table.getByText("Todavía no hay productos en el catálogo.")).toBeVisible();
  const emptyRow = table
    .getByRole("row")
    .filter({ hasText: "Todavía no hay productos en el catálogo." });
  await expect(emptyRow.locator("td")).toHaveAttribute("colspan", "4");
  await expect(page.getByLabel("Productos por página")).toHaveValue("20");
});

test("keeps catalog list filters and pagination usable on a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, { profile: ADMIN, products: listingSeed() });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();

  const fits = await page.evaluate(() => {
    const inside = (element: Element | null) => {
      if (element === null) {
        return false;
      }
      const rect = element.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= window.innerWidth + 1;
    };
    const create = [...document.querySelectorAll("a")].find(
      (link) => link.textContent?.includes("Nuevo producto") ?? false,
    );
    return {
      search: inside(document.getElementById("catalog-search")),
      create: inside(create ?? null),
      size: inside(document.querySelector('select[name="pageSize"]')),
      overflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
    };
  });
  expect(fits).toEqual({ search: true, create: true, size: true, overflow: true });
});

test("matches the Nuevo producto action size to the create flow primary actions", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo");
  const listAction = page.getByRole("link", { name: "Nuevo producto" });
  await expect(listAction).toBeVisible();
  const listBox = await listAction.boundingBox();

  await page.goto("/catalogo/nuevo");
  const nextAction = page.getByRole("button", { name: "Continuar" });
  await expect(nextAction).toBeVisible();
  const nextBox = await nextAction.boundingBox();

  await page.getByLabel("Nombre del producto").fill("Tamaño");
  await nextAction.click();
  await nextAction.click();
  await nextAction.click();
  await nextAction.click();
  const saveAction = page.getByRole("button", { name: "Guardar producto" });
  await expect(saveAction).toBeVisible();
  const saveBox = await saveAction.boundingBox();

  expect(listBox).not.toBeNull();
  expect(nextBox).not.toBeNull();
  expect(saveBox).not.toBeNull();
  expect(listBox?.height).toBe(nextBox?.height);
  expect(listBox?.height).toBe(saveBox?.height);
  expect(listBox?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("shows a retryable error on transient catalog list failure", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    failures: { listFailures: [503] },
  });

  await page.goto("/catalogo");

  await expect(page.getByRole("alert").filter({ hasText: "No pudimos cargar el catálogo. Intentá nuevamente." })).toBeVisible();
  await expect(page.getByText("Todavía no hay productos en el catálogo.")).toHaveCount(0);
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("creates a product and navigates to its detail", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo");
  await page.getByRole("link", { name: "Nuevo producto" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Datos del producto" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Ruta de navegación" }).locator('[aria-current="page"]'),
  ).toHaveText("Nuevo producto");
  await page.getByLabel("Nombre del producto").fill("Inflador");
  for (let step = 1; step < 5; step += 1) {
    await page.getByRole("button", { name: "Continuar" }).click();
  }
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { name: "Inflador" })).toBeVisible();
  const log = await api.fetchLog();
  expect(log.filter((entry) => entry.method === "POST")).toHaveLength(1);
  const post = log.find((entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"));
  expect(post?.credentials).toBe("include");
  expect(post?.body).toBe(JSON.stringify({ name: "Inflador" }));
});

test("shows contract validation errors next to the product name field", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, rejectProductName: "Rechazado" });

  await page.goto("/catalogo/nuevo");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Ingresá un nombre para el producto.")).toBeVisible();
  await expect(page.getByLabel("Nombre del producto")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Nombre del producto").fill("Rechazado");
  for (let step = 1; step < 5; step += 1) {
    await page.getByRole("button", { name: "Continuar" }).click();
  }
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
});

test("manages variants, presentations and prices with duplicate and validation feedback", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await openDetailTab(page, "Presentaciones");
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();

  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Rojo");
  await page.getByRole("dialog").getByLabel("Talla").fill("#5");
  await page.getByRole("dialog").getByLabel("Diseño").fill("Liso");
  await page.getByRole("dialog").getByLabel("Material").fill("Látex");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();

  await page.getByRole("dialog").getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(variantRow(page, "Azul")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const variantSections = await openAddPresentation(page, "Azul");
  await variantSections.getByLabel("Unidades por presentación").fill("0");
  await variantSections.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(variantSections.getByText("Ingresá una cantidad de unidades mayor a 0.")).toBeVisible();

  await variantSections.getByLabel("Tipo de presentación").selectOption("loose_units");
  await variantSections.getByLabel("Unidades por presentación").fill("1");
  await variantSections.getByRole("button", { name: "Agregar presentación" }).click();
  const newPresentation = page.locator("li", { hasText: "Unidades sueltas" });
  await expect(newPresentation).toBeVisible();
  await newPresentation.getByRole("button", { name: "Editar precios" }).click();
  await page.getByLabel("Precio de venta (Q)").fill("7.50");
  await page.getByLabel("Costo (Q)").fill("4.25");
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("Precio de venta: Q 7.50")).toBeVisible();
  await expect(page.getByText("Costo: Q 4.25")).toBeVisible();
  expect(await patchBodies(page)).toContainEqual({
    sellingPriceCentavos: 750,
    costCentavos: 425,
  });
  expect(api.products[0]?.variants).toHaveLength(2);
});

test("edits product name, variant attributes and presentation packaging with absolute PATCH bodies", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

  const productForm = await openProductEditor(page);
  await productForm.getByLabel("Nombre del producto").fill("Globo premium");
  await productForm.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByRole("heading", { name: "Globo premium" })).toBeVisible();
  expect(api.products[0]?.name).toBe("Globo premium");

  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Talla").fill("");
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(variantRow(page, "Color: Azul")).toBeVisible();
  expect(api.products[0]?.variants[0]?.attributes).toEqual([
    { attributeId: "attribute-2", value: "Azul" },
    { attributeId: "attribute-3", value: "Liso" },
    { attributeId: "attribute-4", value: "Látex" },
  ]);

  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByLabel("Tipo de presentación").selectOption("loose_units");
  await presentationForm.getByLabel("Unidades por presentación").fill("50");
  await presentationForm.getByLabel("Se vende completo").check();
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page.getByText("Unidades sueltas · 50 unidades")).toBeVisible();
  await expect(page.getByText("Se vende completo: Sí")).toBeVisible();
  expect(api.products[0]?.variants[0]?.presentations[0]).toMatchObject({
    packagingType: "loose_units",
    unitsPerPresentation: 50,
    soldOnlyComplete: true,
  });

  const log = await api.fetchLog();
  const patches = log
    .filter((entry) => entry.method === "PATCH")
    .map((entry) => ({
      url: entry.url,
      body: entry.body ? JSON.parse(entry.body) : null,
    }));
  expect(patches).toContainEqual({
    url: expect.stringContaining("/api/catalog/products/product-1"),
    body: { name: "Globo premium" },
  });
  expect(patches).toContainEqual({
    url: expect.stringContaining("/api/catalog/variants/variant-1"),
    body: {
      attributes: [
        { attributeId: "attribute-1", value: null },
        { attributeId: "attribute-2", value: "Azul" },
        { attributeId: "attribute-3", value: "Liso" },
        { attributeId: "attribute-4", value: "Látex" },
      ],
    },
  });
  expect(patches).toContainEqual({
    url: expect.stringContaining("/api/catalog/presentations/presentation-1"),
    body: {
      packagingType: "loose_units",
      unitsPerPresentation: 50,
      soldOnlyComplete: true,
    },
  });
});

test("validates product edit and retries the same body after ambiguous and invalid failures", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: { productUpdateFailures: [503, 400] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openProductEditor(page);
  await form.getByLabel("Nombre del producto").fill("");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(form.getByText("Ingresá un nombre para el producto.")).toBeVisible();

  await form.getByLabel("Nombre del producto").fill("Globo nuevo");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No pudimos guardar el nombre del producto. Intentá nuevamente." }),
  ).toBeVisible();
  await expect(page.getByText(/No pudimos confirmar si se guardó/)).toHaveCount(0);

  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByRole("heading", { name: "Globo nuevo" })).toBeVisible();
  const bodies = (await api.fetchLog())
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/products/product-1"))
    .map((entry) => entry.body);
  expect(bodies).toEqual([
    JSON.stringify({ name: "Globo nuevo" }),
    JSON.stringify({ name: "Globo nuevo" }),
    JSON.stringify({ name: "Globo nuevo" }),
  ]);
});

test("maps product edit denial and neutral conflict feedback then allows retry", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { productUpdateFailures: [403, 409] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openProductEditor(page);
  await form.getByLabel("Nombre del producto").fill("Globo nuevo");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No tenés permiso para editar productos." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByRole("heading", { name: "Globo nuevo" })).toBeVisible();
});

test("maps product edit 404 to the not found state", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { productUpdateFailures: [404] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openProductEditor(page);
  await form.getByLabel("Nombre del producto").fill("Globo nuevo");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByText("No encontramos el producto solicitado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toHaveCount(0);
});

test("redirects to login on a product edit 401", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { productUpdateFailures: [401] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openProductEditor(page);
  await form.getByLabel("Nombre del producto").fill("Globo nuevo");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("validates and maps variant edit failures with ambiguous retry", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantUpdateFailures: [503, 400, 403, { status: 409, message: "Conflict" }] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openVariantEditor(page);
  const color = form.getByLabel("Color");
  await color.fill("Azul");
  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No pudimos guardar la variante. Intentá nuevamente." }),
  ).toBeVisible();
  await expect(page.getByText(/No pudimos confirmar si se guardó/)).toHaveCount(0);

  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Revisá los datos de la variante." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No tenés permiso para editar variantes." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(variantRow(page, "Color: Azul")).toBeVisible();
  const bodies = (await api.fetchLog())
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/variants/variant-1"))
    .map((entry) => entry.body);
  expect(new Set(bodies).size).toBe(1);
  expect(bodies[0]).toBe(
    JSON.stringify({
      attributes: [
        { attributeId: "attribute-1", value: "#5" },
        { attributeId: "attribute-2", value: "Azul" },
        { attributeId: "attribute-3", value: "Liso" },
        { attributeId: "attribute-4", value: "Látex" },
      ],
    }),
  );
});

test("keeps duplicate variant and presentation conflicts on their specific copy", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    products: [
      {
        id: "product-1",
        name: "Globo metálico",
        variantAttributes: [
          { id: "attribute-1", name: "Talla" },
          { id: "attribute-2", name: "Color" },
          { id: "attribute-3", name: "Diseño" },
          { id: "attribute-4", name: "Material" },
        ],
        archivedAt: null,
        createdAt: 1000,
        updatedAt: 1000,
        variants: [
          {
            id: "variant-1",
            productId: "product-1",
            attributes: [
              { attributeId: "attribute-1", value: "#5" },
              { attributeId: "attribute-2", value: "Rojo" },
              { attributeId: "attribute-3", value: "Liso" },
              { attributeId: "attribute-4", value: "Látex" },
            ],
            archivedAt: null,
            createdAt: 1100,
            updatedAt: 1100,
            presentations: [
              {
                id: "presentation-1",
                variantId: "variant-1",
                packagingType: "closed_packaging",
                unitsPerPresentation: 100,
                soldOnlyComplete: false,
                sellingPriceCentavos: 500,
                costCentavos: 300,
                archivedAt: null,
                createdAt: 1200,
                updatedAt: 1300,
              },
            ],
          },
          {
            id: "variant-2",
            productId: "product-1",
            attributes: [
              { attributeId: "attribute-1", value: "#7" },
              { attributeId: "attribute-2", value: "Azul" },
              { attributeId: "attribute-3", value: "Liso" },
              { attributeId: "attribute-4", value: "Látex" },
            ],
            archivedAt: null,
            createdAt: 1400,
            updatedAt: 1400,
            presentations: [],
          },
        ],
      },
    ],
    failures: {
      variantUpdateFailures: [
        { status: 409, message: "Catalog variant combination already exists for product" },
      ],
      presentationUpdateFailures: [
        { status: 409, message: "Catalog presentation combination already exists for variant" },
      ],
    },
  });

  await page.goto("/catalogo/product-1");
  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Talla").fill("#7");
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    variantForm
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByLabel("Unidades por presentación").fill("200");
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    presentationForm
      .getByRole("alert")
      .filter({ hasText: "Ya existe una presentación con esa combinación para esta variante." }),
  ).toBeVisible();
});

test("validates presentation packaging edit and maps ambiguous and invalid failures", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: { presentationUpdateFailures: [503, 400] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openPresentationEditor(page);
  await form.getByLabel("Unidades por presentación").fill("0");
  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(form.getByText("Ingresá una cantidad de unidades mayor a 0.")).toBeVisible();
  expect((await api.fetchLog()).filter((entry) => entry.method === "PATCH")).toHaveLength(0);

  await form.getByLabel("Unidades por presentación").fill("50");
  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No pudimos guardar la presentación. Intentá nuevamente." }),
  ).toBeVisible();
  await expect(page.getByText(/No pudimos confirmar si se guardó/)).toHaveCount(0);

  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Revisá los datos de la presentación." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page.getByText("Empaque cerrado · 50 unidades")).toBeVisible();
  const bodies = (await api.fetchLog())
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/presentations/presentation-1"))
    .map((entry) => entry.body);
  expect(new Set(bodies).size).toBe(1);
  expect(bodies[0]).toBe(
    JSON.stringify({
      packagingType: "closed_packaging",
      unitsPerPresentation: 50,
      soldOnlyComplete: false,
    }),
  );
});

test("maps presentation edit stock movement conflict and other failures", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    presentationsWithStockMovements: ["presentation-1"],
    failures: {
      presentationUpdateFailures: [403, { status: 409, message: "Conflict" }],
    },
  });

  await page.goto("/catalogo/product-1");
  const form = await openPresentationEditor(page);
  await form.getByLabel("Tipo de presentación").selectOption("loose_units");
  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No tenés permiso para editar presentaciones." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    form
      .getByRole("alert")
      .filter({
        hasText:
          "La presentación ya tiene movimientos de stock; para cambiar el empaque o las unidades creá una nueva presentación.",
      }),
  ).toBeVisible();
});

test("maps variant and presentation edit 404 to the not found state", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantUpdateFailures: [404], presentationUpdateFailures: [404] },
  });

  await page.goto("/catalogo/product-1");
  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page.getByText("No encontramos el producto solicitado.")).toBeVisible();

  await page.goto("/catalogo/product-1");
  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByLabel("Unidades por presentación").fill("50");
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page.getByText("No encontramos el producto solicitado.")).toBeVisible();
});

test("redirects to login on variant edit 401", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantUpdateFailures: [401] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openVariantEditor(page);
  await form.getByLabel("Color").fill("Azul");
  await form.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("redirects to login on presentation edit 401", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { presentationUpdateFailures: [401] },
  });

  await page.goto("/catalogo/product-1");
  const form = await openPresentationEditor(page);
  await form.getByLabel("Unidades por presentación").fill("50");
  await form.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("locks catalog edit actions while the post-mutation reload is pending", async ({ page }) => {
  const productGate = deferred();
  const variantGate = deferred();
  const presentationGate = deferred();
  await openCatalogApi(page, {
    profile: ADMIN,
    productGetGates: [undefined, productGate.promise, variantGate.promise, presentationGate.promise],
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

  const productForm = await openProductEditor(page);
  await productForm.getByLabel("Nombre del producto").fill("Globo premium");
  await productForm.getByRole("button", { name: "Actualizar" }).click();
  await expect(productForm.getByLabel("Nombre del producto")).toBeDisabled();
  await expect(productForm.getByLabel("Estado")).toBeDisabled();
  await expect(productForm.getByRole("button", { name: "Actualizar" })).toBeDisabled();
  await openDetailTab(page, "Variantes");
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  productGate.resolve();
  await expect(page.getByRole("heading", { name: "Globo premium" })).toBeVisible();
  const reloadedForm = await openProductEditor(page);
  await expect(reloadedForm.getByLabel("Nombre del producto")).toBeEnabled();

  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  await openDetailTab(page, "Presentaciones");
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeDisabled();
  variantGate.resolve();
  await expect(variantRow(page, "Color: Azul")).toBeVisible();
  await openDetailTab(page, "Variantes");
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeEnabled();

  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByLabel("Unidades por presentación").fill("50");
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeDisabled();
  await openDetailTab(page, "Variantes");
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  await openDetailTab(page, "Presentaciones");
  presentationGate.resolve();
  await expect(page.getByText("Empaque cerrado · 50 unidades")).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeEnabled();
});

test("views detail read-only for sales without sending or showing costs", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo/product-1");

  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByLabel("Nombre del producto")).toBeDisabled();
  await expect(page.getByLabel("Estado")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar producto" })).toHaveCount(0);
  await openDetailTab(page, "Variantes");
  await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await openDetailTab(page, "Presentaciones");
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
});

test("omits cost from price updates when the capability is not granted", async ({ page }) => {
  await openCatalogApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["catalog:read", "catalog:manage"],
    },
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Presentaciones");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Editar precios" }).click();
  await expect(page.getByLabel("Costo (Q)")).toHaveCount(0);
  await page.getByLabel("Precio de venta (Q)").fill("6.00");
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("Precio de venta: Q 6.00")).toBeVisible();
  const bodies = await patchBodies(page);
  expect(bodies).toContainEqual({ sellingPriceCentavos: 600 });
  expect(JSON.stringify(bodies)).not.toContain("costCentavos");
});

test("shows a clear denial on catalog mutations forbidden by the API", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read", "catalog:manage"] },
    failures: { createFailures: [403] },
  });

  await openCreatePreview(page, "Sin permiso");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No tenés permiso para crear productos." })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
});

test("shows neutral retryable copy when product creation conflicts", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { createFailures: [409] },
  });

  await openCreatePreview(page, "Producto concurrente");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);

  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByRole("heading", { name: "Producto concurrente" })).toBeVisible();
});

test("redirects to login when a catalog list session expires", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    failures: { listFailures: [401] },
  });

  await page.goto("/catalogo");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
});

test("redirects to login when a catalog mutation session expires", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { createFailures: [401] },
  });

  await openCreatePreview(page, "Sesión vencida");
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("shows a not found state on product detail", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/no-existe");

  await expect(page.getByText("No encontramos el producto solicitado.")).toBeVisible();
  await expect(page.getByText("Cargando producto…")).toHaveCount(0);
});

test("shows a retryable error on transient product detail failure", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { getFailures: [503] },
  });

  await page.goto("/catalogo/product-1");
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar el producto. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
});

test("shows price update 403 and 409 feedback", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { pricesFailures: [403, 409] },
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Presentaciones");
  await page.getByRole("button", { name: "Editar precios" }).click();
  await page.getByLabel("Precio de venta (Q)").fill("6.00");
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para modificar precios." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("Precio de venta: Q 6.00")).toBeVisible();
});

test("shows uncertain-result warnings on variant and presentation mutations", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantFailures: [503], presentationFailures: [503] },
  });

  await page.goto("/catalogo/product-1");
  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Verde");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  const variantAlert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar." });
  await expect(variantAlert).toBeVisible();
  await expect(variantAlert.getByRole("link", { name: "Revisar el catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(page.getByText("No pudimos guardar la variante. Intentá nuevamente.")).toHaveCount(0);
  await page.getByRole("button", { name: "Agregar variante" }).click();
  const greenVariant = variantRow(page, "Verde");
  await expect(greenVariant).toBeVisible();

  const presentationForm = await openAddPresentation(page, "Verde");
  await presentationForm.getByRole("button", { name: "Agregar presentación" }).click();
  const presentationAlert = presentationForm
    .getByRole("alert")
    .filter({ hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar." });
  await expect(presentationAlert).toBeVisible();
  await expect(
    presentationAlert.getByRole("link", { name: "Revisar el catálogo" }),
  ).toHaveAttribute("href", "/catalogo");
  await expect(
    presentationForm.getByText("No pudimos guardar la presentación. Intentá nuevamente."),
  ).toHaveCount(0);
  await presentationForm.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(greenVariant.getByText("Empaque cerrado · 1 unidades")).toBeVisible();
});

test("warns that a stalled product create has an uncertain result instead of a safe retry", async ({ page }) => {
  test.setTimeout(20_000);
  await openCatalogApi(page, { profile: ADMIN, stallCreate: true });

  await openCreatePreview(page, "Inflador");
  await page.getByRole("button", { name: "Guardar producto" }).click();

  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar." });
  await expect(alert).toBeVisible({ timeout: 8_000 });
  await expect(alert.getByRole("link", { name: "Revisar el catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(page.getByText("No pudimos crear el producto. Intentá nuevamente.")).toHaveCount(0);
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
});

test("shows a saved notice with retry when a mutation refresh fails", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { getFailures: [null, 503] },
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expect(variantRow(page, "Azul")).toHaveCount(0);

  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(variantRow(page, "Azul")).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("keeps the newest product snapshot when refresh responses resolve out of order", async ({ page }) => {
  const firstRefresh = deferred();
  const secondRefresh = deferred();
  await openCatalogApi(page, {
    profile: ADMIN,
    productGetGates: [undefined, firstRefresh.promise, secondRefresh.promise],
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Verde");
  await page.getByRole("button", { name: "Agregar variante" }).click();

  secondRefresh.resolve();
  await expect(variantRow(page, "Verde")).toBeVisible();

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/catalog/products/product-1") &&
      response.request().method() === "GET",
  );
  firstRefresh.resolve();
  await staleResponse;

  await expect(variantRow(page, "Verde")).toBeVisible();
  await expect(variantRow(page, "Azul")).toBeVisible();
});

for (const scenario of [
  { status: 403, message: "No tenés permiso para consultar este producto." },
  { status: 404, message: "No encontramos el producto solicitado." },
] as const) {
  test(`maps a ${scenario.status} refresh failure after a mutation to its dedicated state`, async ({ page }) => {
    await openCatalogApi(page, {
      profile: ADMIN,
      failures: { getFailures: [null, scenario.status] },
    });

    await page.goto("/catalogo/product-1");
    await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
    await openAddVariant(page);
    await page.getByRole("dialog").getByLabel("Color").fill("Azul");
    await page.getByRole("button", { name: "Agregar variante" }).click();

    await expect(page.getByText(scenario.message)).toBeVisible();
    await expect(variantRow(page, "Azul")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Globo metálico" })).toHaveCount(0);
  });
}

test("redirects to login when a mutation refresh session expires", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { getFailures: [null, 401] },
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await openAddVariant(page);
  await page.getByRole("dialog").getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("catalog route shows no protected content while the guard is unresolved", async ({ page }) => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openCatalogApi(page, { profile: ADMIN, sessionGate: gate });

  const navigation = page.goto("/catalogo");
  await expect(page.getByRole("status")).toContainText("Verificando acceso");
  await expect(page.getByRole("heading", { name: "Catálogo" })).toHaveCount(0);
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catálogo" })).toHaveCount(0);
  release();
  await navigation;
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("catalog route shows no protected content when the guard fails transiently", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, staffFailures: [503] });

  await page.goto("/catalogo");

  await expect(page.getByText("No pudimos verificar tu acceso. Intentá nuevamente.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toHaveCount(0);
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Catálogo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

for (const target of ["product", "variant", "presentation"] as const) {
  const copy = ARCHIVE_TARGETS[target];
  const entityId =
    target === "product" ? "product-1" : target === "variant" ? "variant-1" : "presentation-1";

  test(`archives and unarchives a ${target} with confirmation`, async ({ page }) => {
    const api = await openCatalogApi(page, { profile: ADMIN });

    await page.goto("/catalogo/product-1");
    await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

    await triggerArchive(page, target, "archive");
    await expect(page.getByText(copy.archiveQuestion)).toBeVisible();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(ownArchivedAt(api.products, target)).toBeNull();

    await triggerArchive(page, target, "archive");
    await page.getByRole("button", { name: "Confirmar archivo" }).click();
    await expect(page.getByText(copy.archiveMarker, { exact: true }).first()).toBeVisible();
    expect(ownArchivedAt(api.products, target)).not.toBeNull();

    if (target === "product") {
      await expect(page.getByLabel("Estado")).toHaveValue("archived");
      const form = page.getByRole("form", { name: "Datos del producto" });
      await expect(form.getByLabel("Nombre del producto")).toBeDisabled();
      await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
      await openDetailTab(page, "Variantes");
      await expect(page.getByText("Variante archivada", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
      await openDetailTab(page, "Presentaciones");
      await expect(page.getByText("Presentación archivada", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
    } else if (target === "variant") {
      await expect(page.getByText("Variante archivada", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
      await openDetailTab(page, "Presentaciones");
      await expect(page.getByText("Presentación archivada", { exact: true }).first()).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Agregar presentación" }),
      ).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
      await openDetailTab(page, "General");
      await expect(page.getByLabel("Nombre del producto")).toBeEnabled();
    } else {
      await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Agregar presentación" }),
      ).toBeVisible();
      await openDetailTab(page, "Variantes");
      await expect(page.getByRole("button", { name: "Editar variante" })).toBeVisible();
    }

    await triggerArchive(page, target, "unarchive");
    await expect(page.getByText(copy.unarchiveQuestion)).toBeVisible();
    await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
    if (target === "product") {
      await expect(page.getByLabel("Estado")).toHaveValue("active");
    } else {
      await expect(page.getByRole("button", { name: copy.archiveButton })).toBeVisible();
    }
    await expect(page.getByText(copy.archiveMarker, { exact: true })).toHaveCount(0);
    expect(ownArchivedAt(api.products, target)).toBeNull();

    const log = await api.fetchLog();
    const archiveRequests = log.filter(
      (entry) =>
        entry.method === "POST" && entry.url.endsWith(`/${target}s/${entityId}/archive`),
    );
    const unarchiveRequests = log.filter(
      (entry) =>
        entry.method === "POST" && entry.url.endsWith(`/${target}s/${entityId}/unarchive`),
    );
    expect(archiveRequests).toHaveLength(1);
    expect(archiveRequests[0]?.credentials).toBe("include");
    expect(unarchiveRequests).toHaveLength(1);
    expect(unarchiveRequests[0]?.credentials).toBe("include");
  });

  for (const action of ["archive", "unarchive"] as const) {
    const actionCopy = {
      button: action === "archive" ? copy.archiveButton : copy.unarchiveButton,
      confirm: action === "archive" ? "Confirmar archivo" : "Confirmar desarchivo",
      forbidden: action === "archive" ? copy.archiveForbidden : copy.unarchiveForbidden,
      uncertain: action === "archive" ? copy.archiveUncertain : copy.unarchiveUncertain,
    };

    test(`maps ${action} 400, 403 and 409 feedback for a ${target}`, async ({ page }) => {
      const products = seedForArchive(target, action);
      const initialArchivedAt = ownArchivedAt(products, target);
      await openCatalogApi(page, {
        profile: ADMIN,
        products,
        failures: archiveFailureOptions(action, [400, 403, 409]),
      });

      await page.goto("/catalogo/product-1");
      await triggerArchive(page, target, action);
      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "Revisá los datos del catálogo." }),
      ).toBeVisible();

      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(page.getByRole("alert").filter({ hasText: actionCopy.forbidden })).toBeVisible();

      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
      ).toBeVisible();
      expect(ownArchivedAt(products, target)).toBe(initialArchivedAt);
    });

    test(`maps ${action} 404 to not found for a ${target}`, async ({ page }) => {
      await openCatalogApi(page, {
        profile: ADMIN,
        products: seedForArchive(target, action),
        failures: archiveFailureOptions(action, [404]),
      });
      await page.goto("/catalogo/product-1");
      await triggerArchive(page, target, action);
      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(page.getByText("No encontramos el producto solicitado.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Globo metálico" })).toHaveCount(0);
    });

    test(`redirects to login on ${action} 401 for a ${target}`, async ({ page }) => {
      await openCatalogApi(page, {
        profile: ADMIN,
        products: seedForArchive(target, action),
        failures: archiveFailureOptions(action, [401]),
      });
      await page.goto("/catalogo/product-1");
      await triggerArchive(page, target, action);
      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    });

    test(`retries an ambiguous ${action} of a ${target} with uncertain copy`, async ({ page }) => {
      const products = seedForArchive(target, action);
      await openCatalogApi(page, {
        profile: ADMIN,
        products,
        failures: archiveFailureOptions(action, [{ status: 503, apply: true }]),
      });

      await page.goto("/catalogo/product-1");
      await triggerArchive(page, target, action);
      await page.getByRole("button", { name: actionCopy.confirm }).click();
      await expect(page.getByRole("alert").filter({ hasText: actionCopy.uncertain })).toBeVisible();
      await page.getByRole("button", { name: "Reintentar" }).click();

      if (action === "archive") {
        if (target === "product") {
          await expect(page.getByLabel("Estado")).toHaveValue("archived");
        } else {
          await expect(page.getByRole("button", { name: copy.unarchiveButton })).toBeVisible();
        }
        expect(ownArchivedAt(products, target)).not.toBeNull();
      } else {
        if (target === "product") {
          await expect(page.getByLabel("Estado")).toHaveValue("active");
        } else {
          await expect(page.getByRole("button", { name: copy.archiveButton })).toBeVisible();
        }
        expect(ownArchivedAt(products, target)).toBeNull();
      }
      const log = await page.evaluate(() => window.__catalogFetchLog ?? []);
      const requests = log.filter(
        (entry) =>
          entry.method === "POST" &&
          entry.url.endsWith(`/${action}`) &&
          entry.url.includes(`/${entityId}/`),
      );
      expect(requests).toHaveLength(2);
    });
  }
}

test("locks catalog archive actions while their reload is pending", async ({ page }) => {
  const productArchiveGate = deferred();
  const productUnarchiveGate = deferred();
  const variantArchiveGate = deferred();
  const presentationArchiveGate = deferred();
  await openCatalogApi(page, {
    profile: ADMIN,
    productGetGates: [
      undefined,
      productArchiveGate.promise,
      productUnarchiveGate.promise,
      presentationArchiveGate.promise,
      variantArchiveGate.promise,
    ],
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

  const status = page.getByLabel("Estado");
  await status.selectOption("archived");
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(status).toBeDisabled();
  productArchiveGate.resolve();
  await expect(status).toHaveValue("archived");
  await expect(status).toBeEnabled();

  await status.selectOption("active");
  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(status).toBeDisabled();
  productUnarchiveGate.resolve();
  await expect(status).toHaveValue("active");
  await expect(status).toBeEnabled();

  await openDetailTab(page, "Presentaciones");
  await page.getByRole("button", { name: "Archivar presentación" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toBeDisabled();
  presentationArchiveGate.resolve();
  await expect(page.getByRole("button", { name: "Desarchivar presentación" })).toBeEnabled();

  await openDetailTab(page, "Variantes");
  await page.getByRole("button", { name: "Archivar variante" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(page.getByRole("button", { name: "Archivar variante" })).toBeDisabled();
  variantArchiveGate.resolve();
  await expect(page.getByRole("button", { name: "Desarchivar variante" })).toBeEnabled();
});

test("maps archived conflict copy across edit and price forms", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: {
      productUpdateFailures: [{ status: 409, message: "Catalog product is archived" }],
      variantUpdateFailures: [{ status: 409, message: "Catalog variant is archived" }],
      presentationUpdateFailures: [{ status: 409, message: "Catalog presentation is archived" }],
      pricesFailures: [{ status: 409, message: "Catalog presentation is archived" }],
    },
  });

  await page.goto("/catalogo/product-1");
  const productForm = await openProductEditor(page);
  await productForm.getByLabel("Nombre del producto").fill("Globo nuevo");
  await productForm.getByRole("button", { name: "Actualizar" }).click();
  await expect(
    productForm
      .getByRole("alert")
      .filter({ hasText: "El producto está archivado y no se puede modificar." }),
  ).toBeVisible();
  await productForm.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await page.goto("/catalogo/product-1");

  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    variantForm
      .getByRole("alert")
      .filter({ hasText: "La variante está archivada y no se puede modificar." }),
  ).toBeVisible();
  await variantForm.getByRole("button", { name: "Cancelar" }).click();

  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(
    presentationForm
      .getByRole("alert")
      .filter({ hasText: "La presentación está archivada y no se puede modificar." }),
  ).toBeVisible();
  await presentationForm.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Editar precios" }).click();
  await page.getByLabel("Precio de venta (Q)").fill("6.00");
  await page.getByRole("button", { name: "Guardar precios" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "La presentación está archivada y no se puede modificar." }),
  ).toBeVisible();
});

test("maps archived, duplicate and neutral conflicts on creation forms", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: {
      variantFailures: [
        { status: 409, message: "Catalog product is archived" },
        { status: 409, message: "Catalog variant combination already exists for product" },
        { status: 409, message: "Conflict" },
      ],
      presentationFailures: [
        { status: 409, message: "Catalog variant is archived" },
        { status: 409, message: "Catalog presentation combination already exists for variant" },
        { status: 409, message: "Conflict" },
      ],
    },
  });

  await page.goto("/catalogo/product-1");
  const addVariant = await openAddVariant(page);
  await addVariant.getByLabel("Color").fill("Verde");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    addVariant
      .getByRole("alert")
      .filter({ hasText: "El producto está archivado y no se puede modificar." }),
  ).toBeVisible();
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    addVariant
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    addVariant
      .getByRole("alert")
      .filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await addVariant.getByRole("button", { name: "Cancelar" }).click();

  const addPresentation = await openAddPresentation(page, "Talla: #5");
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    addPresentation
      .getByRole("alert")
      .filter({ hasText: "La variante está archivada y no se puede modificar." }),
  ).toBeVisible();
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    addPresentation
      .getByRole("alert")
      .filter({ hasText: "Ya existe una presentación con esa combinación para esta variante." }),
  ).toBeVisible();
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    addPresentation
      .getByRole("alert")
      .filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
});

test("allows editing only Se vende completo when the presentation has stock movements", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    presentationsWithStockMovements: ["presentation-1"],
  });

  await page.goto("/catalogo/product-1");
  const form = await openPresentationEditor(page);
  await form.getByLabel("Se vende completo").check();
  await form.getByRole("button", { name: "Guardar presentación" }).click();

  await expect(page.getByText("Se vende completo: Sí")).toBeVisible();
  expect(api.products[0]?.variants[0]?.presentations[0]?.soldOnlyComplete).toBe(true);
  const bodies = (await api.fetchLog())
    .filter(
      (entry) =>
        entry.method === "PATCH" && entry.url.includes("/api/catalog/presentations/presentation-1"),
    )
    .map((entry) => entry.body);
  expect(bodies).toContain(
    JSON.stringify({
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: true,
    }),
  );
});

test("searches catalog products after debounced typing without search or clear buttons", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: SALES, products: listingSeed() });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Buscar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Limpiar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);
  await expect(page.getByLabel("Mostrar archivados")).toBeVisible();

  const initialRequests = await catalogListRequests(page);
  expect(initialRequests).toHaveLength(1);
  const initialUrl = new URL(initialRequests[0]?.url ?? "");
  expect(initialUrl.searchParams.get("limit")).toBe("21");
  expect(initialUrl.searchParams.has("query")).toBe(false);
  expect(initialUrl.searchParams.has("includeArchived")).toBe(false);

  await page.getByLabel("Buscar producto o atributo").pressSequentially("serp", { delay: 20 });
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  const searchRequests = (await catalogListRequests(page)).slice(initialRequests.length);
  expect(searchRequests).toHaveLength(1);
  const searchUrl = new URL(searchRequests[0]?.url ?? "");
  expect(searchUrl.searchParams.get("query")).toBe("serp");
  expect(searchUrl.searchParams.get("limit")).toBe("21");
  expect(page.url()).not.toContain("serp");

  const beforeInvalid = (await catalogListRequests(page)).length;
  await page.getByLabel("Buscar producto o atributo").fill("x".repeat(101));
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
  expect((await catalogListRequests(page)).length).toBe(beforeInvalid);

  await page.getByLabel("Buscar producto o atributo").fill("No existe");
  await expect(page.getByText("No encontramos productos con esos criterios.")).toBeVisible();
  expect(api.products).toHaveLength(3);
});

test("maps a catalog list 400 to inline invalid correction without retry", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, failures: { listFailures: [400] } });

  await page.goto("/catalogo");

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  await page.getByLabel("Buscar producto o atributo").fill("Globo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("shows archived products immediately with Mostrar archivados", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, products: listingSeed() });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);

  await page.getByLabel("Mostrar archivados").check();
  const archivedRow = page.getByRole("row").filter({ hasText: "Producto archivado" });
  await expect(archivedRow).toBeVisible();
  await expect(archivedRow.getByText("Archivado", { exact: true })).toBeVisible();
  const requests = await catalogListRequests(page);
  const archivedUrl = new URL(requests[requests.length - 1]?.url ?? "");
  expect(archivedUrl.searchParams.get("includeArchived")).toBe("true");
  expect(archivedUrl.searchParams.get("limit")).toBe("21");
  expect(archivedUrl.searchParams.has("after")).toBe(false);

  await page.getByLabel("Mostrar archivados").uncheck();
  await expect(page.getByLabel("Mostrar archivados")).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);
  const afterUncheck = await catalogListRequests(page);
  const lastUrl = new URL(afterUncheck[afterUncheck.length - 1]?.url ?? "");
  expect(lastUrl.searchParams.has("includeArchived")).toBe(false);
});

test("shows an accessible skeleton while the catalog list loads", async ({ page }) => {
  const gate = deferred();
  await openCatalogApi(page, { profile: SALES, listGates: [gate.promise] });
  const listRequest = page.waitForRequest(
    (request) =>
      request.method() === "GET" &&
      new URL(request.url()).pathname === "/api/catalog/products",
  );

  await page.goto("/catalogo");
  await listRequest;
  const status = page.getByRole("status", { name: "Cargando catálogo" });
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute("aria-busy", "true");
  const region = page.getByRole("region", { name: "Productos del catálogo" });
  const table = region.getByRole("table");
  await expect(table.locator("tbody tr[aria-hidden=\"true\"]")).not.toHaveCount(0);
  const skeletonBlock = table.locator("[data-slot=\"skeleton\"]").first();
  await expect(skeletonBlock).toBeVisible();
  const skeleton = await skeletonBlock.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      height: rect.height,
      width: rect.width,
      background: getComputedStyle(element).backgroundColor,
    };
  });
  expect(skeleton.width).toBeGreaterThan(0);
  expect(skeleton.height).toBeGreaterThan(0);
  expect(skeleton.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(skeleton.background).not.toBe("rgb(255, 255, 255)");
  const regionBackground = await region.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(skeleton.background).not.toBe(regionBackground);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);

  gate.resolve();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(status).toHaveCount(0);
});

test("shows the skeleton while a debounced search is loading", async ({ page }) => {
  const gate = deferred();
  await openCatalogApi(page, {
    profile: SALES,
    products: listingSeed(),
    listGates: [undefined, gate.promise],
  });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await page.getByLabel("Buscar producto o atributo").fill("serpentina");
  const status = page.getByRole("status", { name: "Cargando catálogo" });
  await expect(status).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);

  gate.resolve();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(status).toHaveCount(0);
});

test("keeps the table frame mounted while typing loads the skeleton and settles reverted text", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: SALES, products: listingSeed() });
  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();

  const status = page.getByRole("status", { name: "Cargando catálogo" });
  const header = page.getByRole("columnheader", { name: "Producto" });
  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  const search = page.getByLabel("Buscar producto o atributo");
  const response = page.waitForResponse((candidate) => {
    const url = new URL(candidate.url());
    return url.pathname === "/api/catalog/products" && url.searchParams.get("query") === "serp";
  });

  await search.fill("serp");
  await expect(status).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  await expect(header).toBeVisible();
  await expect(nav).toBeVisible();
  await response;
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(status).toHaveCount(0);
  await expect(header).toBeVisible();
  await expect(nav).toBeVisible();

  await search.fill("glob");
  await expect(status).toBeVisible();
  await search.fill("");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(status).toHaveCount(0);
});

for (const [profileName, profile] of [
  ["sales", SALES],
  ["administration", ADMIN],
] as const) {
  test(`keeps header footer focus and geometry while a page change holds the skeleton (${profileName})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 2400 });
    await openCatalogApi(page, { profile, products: manyProducts(45) });
    await page.goto("/catalogo");
    await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();

    const status = page.getByRole("status", { name: "Cargando catálogo" });
    const header = page.getByRole("columnheader", { name: "Producto" });
    const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
    const next = nav.getByRole("button", { name: "Siguiente" });
    const loadedGeometry = await catalogGeometry(page);
    const response = page.waitForResponse((candidate) => {
      const url = new URL(candidate.url());
      return url.pathname === "/api/catalog/products" && url.searchParams.get("after") === "product-20";
    });

    await next.click();
    await expect(status).toBeVisible();
    const loadingGeometry = await catalogGeometry(page);
    expectCatalogGeometryToStayStable(loadedGeometry, loadingGeometry);
    await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toHaveCount(0);
    await expect(header).toBeVisible();
    await expect(nav).toBeVisible();
    await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();
    await expect(next).toBeEnabled();
    await expect(next).toBeFocused();
    await response;
    await page.waitForTimeout(150);
    await expect(status).toBeVisible();
    await expect(header).toBeVisible();
    await expect(nav).toBeVisible();
    await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
    await expect(status).toHaveCount(0);
    await expect(header).toBeVisible();
    await expect(nav).toBeVisible();
  });
}

test("paginates with a cursor stack using lookahead rows and Anterior and Siguiente", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, products: manyProducts(45) });

  await page.goto("/catalogo");
  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toHaveCount(0);
  await expect(nav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Anterior" })).toBeDisabled();
  await expect(nav.getByRole("button", { name: "Siguiente" })).toBeEnabled();

  await nav.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 40", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 41", exact: true })).toHaveCount(0);
  await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();

  await nav.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("link", { name: "Producto 41", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 45", exact: true })).toBeVisible();
  await expect(nav.getByText("Página 3", { exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Siguiente" })).toBeDisabled();

  await nav.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();

  await nav.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();
  await expect(nav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Anterior" })).toBeDisabled();

  const requests = await catalogListRequests(page);
  expect(requests).toHaveLength(5);
  const afters = requests.map((request) => new URL(request.url).searchParams.get("after"));
  const limits = requests.map((request) => new URL(request.url).searchParams.get("limit"));
  expect(afters).toEqual([null, "product-20", "product-40", "product-20", null]);
  expect(limits).toEqual(["21", "21", "21", "21", "21"]);
});

test("offers 10, 20 and 50 page sizes and resets the cursor on size change", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, products: manyProducts(25) });

  await page.goto("/catalogo");
  const sizeSelect = page.getByLabel("Productos por página");
  await expect(sizeSelect).toHaveValue("20");
  await expect(sizeSelect.locator("option")).toHaveText(["10", "20", "50"]);
  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  await nav.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();

  await sizeSelect.selectOption("10");
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 10", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 11", exact: true })).toHaveCount(0);
  await expect(nav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Anterior" })).toBeDisabled();
  const resized = await catalogListRequests(page);
  const resizedUrl = new URL(resized[resized.length - 1]?.url ?? "");
  expect(resizedUrl.searchParams.get("limit")).toBe("11");
  expect(resizedUrl.searchParams.has("after")).toBe(false);

  await nav.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("link", { name: "Producto 11", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  const pageTwoSmall = await catalogListRequests(page);
  expect(new URL(pageTwoSmall[pageTwoSmall.length - 1]?.url ?? "").searchParams.get("after")).toBe("product-10");

  await sizeSelect.selectOption("50");
  await expect(nav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Siguiente" })).toBeDisabled();
  const resizedFifty = await catalogListRequests(page);
  const urlFifty = new URL(resizedFifty[resizedFifty.length - 1]?.url ?? "");
  expect(urlFifty.searchParams.get("limit")).toBe("51");
  expect(urlFifty.searchParams.has("after")).toBe(false);
});

test("resets the cursor stack when the search filter changes", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES, products: manyProducts(25) });

  await page.goto("/catalogo");
  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  await nav.getByRole("button", { name: "Siguiente" }).click();
  await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();

  await page.getByLabel("Buscar producto o atributo").fill("Producto 1");
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 10", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toHaveCount(0);
  await expect(nav.getByText("Página 1", { exact: true })).toBeVisible();
  const requests = await catalogListRequests(page);
  const lastUrl = new URL(requests[requests.length - 1]?.url ?? "");
  expect(lastUrl.searchParams.get("query")).toBe("Producto 1");
  expect(lastUrl.searchParams.get("limit")).toBe("21");
  expect(lastUrl.searchParams.has("after")).toBe(false);
});

test("ignores stale catalog list responses when a newer search wins", async ({ page }) => {
  const staleGate = deferred();
  await openCatalogApi(page, {
    profile: SALES,
    products: listingSeed(),
    listGates: [undefined, staleGate.promise, undefined],
  });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();

  const staleRequest = page.waitForRequest((request) => {
    if (request.method() !== "GET") {
      return false;
    }
    const url = new URL(request.url());
    return url.pathname === "/api/catalog/products" && url.searchParams.get("query") === "glob";
  });
  await page.getByLabel("Buscar producto o atributo").fill("glob");
  await staleRequest;

  await page.getByLabel("Buscar producto o atributo").fill("serpentina");
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();

  const staleResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/catalog/products" && url.searchParams.get("query") === "glob";
  });
  staleGate.resolve();
  await staleResponse;

  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
});

test("retries a failed catalog page with the same cursor", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    products: manyProducts(21),
    failures: { listFailures: [null, 409] },
  });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Paginación del catálogo" });
  await nav.getByRole("button", { name: "Siguiente" }).click();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos cargar el catálogo. Intentá nuevamente." });
  await expect(alert).toBeVisible();

  await alert.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toHaveCount(0);
  await expect(nav.getByText("Página 2", { exact: true })).toBeVisible();
  const requests = await catalogListRequests(page);
  expect(requests).toHaveLength(3);
  expect(new URL(requests[1]?.url ?? "").searchParams.get("after")).toBe("product-20");
  expect(new URL(requests[2]?.url ?? "").searchParams.get("after")).toBe("product-20");
  expect(new URL(requests[2]?.url ?? "").searchParams.get("limit")).toBe("21");
});

test("refetches catalog records after back and profile navigation without reusing stale cache", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: SALES, products: listingSeed() });
  const product = api.products[0];
  if (product === undefined) {
    throw new Error("Expected seed product");
  }

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  const initialRequests = await catalogListRequests(page);
  expect(initialRequests).toHaveLength(1);

  await page.getByRole("link", { name: "Globo metálico" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  product.name = "Globo actualizado";

  await page.goBack();
  await expect(page.getByRole("link", { name: "Globo actualizado" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  const afterBack = await catalogListRequests(page);
  expect(afterBack).toHaveLength(initialRequests.length + 1);

  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  await page.getByRole("link", { name: "Mi perfil" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
  product.name = "Globo desde perfil";

  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Catálogo" })
    .click();
  await expect(page.getByRole("link", { name: "Globo desde perfil" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo actualizado" })).toHaveCount(0);
  const afterProfile = await catalogListRequests(page);
  expect(afterProfile).toHaveLength(afterBack.length + 1);
});

test("opens detail edits in modals that keep the draft on outside clicks and restore focus", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Variantes");
  const trigger = page.getByRole("button", { name: "Agregar variante" });
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("form")).toHaveCount(0);

  const form = await openAddVariant(page);
  await form.getByLabel("Color").fill("Azul");
  await page.mouse.click(5, 5);
  await expect(form.getByLabel("Color")).toHaveValue("Azul");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await openAddVariant(page);
  await expect(form.getByLabel("Color")).toHaveValue("");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await api.fetchLog()).filter((entry) => entry.method !== "GET")).toHaveLength(0);
});

test("reloads the product when an uncertain variant creation is dismissed", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantFailures: [503] },
  });
  await page.goto("/catalogo/product-1");
  const form = await openAddVariant(page);
  await form.getByLabel("Color").fill("Azul");
  await form.getByRole("button", { name: "Agregar variante" }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  const reads = async () =>
    (await api.fetchLog()).filter(
      (entry) => entry.method === "GET" && entry.url.endsWith("/products/product-1"),
    ).length;
  const before = await reads();
  await form.getByRole("button", { name: "Cancelar" }).click();
  await expect.poll(reads).toBe(before + 1);
});

test("keeps the product detail within a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Presentaciones");
  await expect(seedPresentationItem(page)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await openVariantEditor(page);
  const box = (await page.getByRole("dialog").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});
