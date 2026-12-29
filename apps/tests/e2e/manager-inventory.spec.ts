import { expect, test, type Page } from "@playwright/test";
import {
  createSeedInventory,
  openInventoryApi,
  type MockMovement,
  type MockProfile,
} from "./helpers/inventory-mock";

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UNCERTAIN_MOVEMENT_MESSAGE =
  "No pudimos confirmar si se registró el movimiento. Reintentá; la misma clave evita duplicados.";

const UNCERTAIN_OPENING_MESSAGE =
  "No pudimos confirmar si se registró la apertura. Reintentá; la misma clave evita duplicados.";

function presentationProduct(
  presentationId: string,
  name: string,
  archived: { product?: number; variant?: number; presentation?: number } = {},
  createdAt = 1200,
  variantAttributes: Array<{ name: string; value?: string }> = [],
) {
  const productId = `product-${presentationId}`;
  const variantId = `variant-${presentationId}`;
  return {
    id: productId,
    name,
    variantAttributes: variantAttributes.map((attribute, index) => ({
      id: `attribute-${presentationId}-${index + 1}`,
      name: attribute.name,
    })),
    archivedAt: archived.product ?? null,
    createdAt: 1000,
    updatedAt: 1000,
    variants: [
      {
        id: variantId,
        productId,
        attributes: variantAttributes.flatMap((attribute, index) =>
          attribute.value === undefined
            ? []
            : [
                {
                  attributeId: `attribute-${presentationId}-${index + 1}`,
                  value: attribute.value,
                },
              ],
        ),
        archivedAt: archived.variant ?? null,
        createdAt: 1100,
        updatedAt: 1100,
        presentations: [
          {
            id: presentationId,
            variantId,
            packagingType: "closed_packaging" as const,
            unitsPerPresentation: 1,
            soldOnlyComplete: false,
            sellingPriceCentavos: 100,
            costCentavos: 50,
            archivedAt: archived.presentation ?? null,
            createdAt,
            updatedAt: 1200,
          },
        ],
      },
    ],
  };
}

function manyPresentations(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return presentationProduct(
      `presentation-${number}`,
      `Producto ${number}`,
      {},
      1000 + number,
    );
  });
}

function movement(
  id: string,
  presentationId: string,
  kind: MockMovement["kind"],
  quantity: number,
  createdAt: number,
  options: {
    direction?: MockMovement["direction"];
    reason?: string | null;
    actorId?: string | null;
    openingId?: string | null;
  } = {},
): MockMovement {
  return {
    id,
    presentationId,
    kind,
    direction: options.direction ?? null,
    quantity,
    reason: options.reason ?? null,
    actorId: options.actorId ?? "user-1",
    openingId: options.openingId ?? null,
    createdAt,
  };
}

function productWithPresentations(
  productId: string,
  variantId: string,
  name: string,
  presentations: Array<{
    id: string;
    packagingType: "closed_packaging" | "loose_units";
    unitsPerPresentation: number;
    soldOnlyComplete?: boolean;
    archivedAt?: number | null;
  }>,
  archived: { product?: number; variant?: number } = {},
) {
  return {
    id: productId,
    name,
    variantAttributes: [],
    archivedAt: archived.product ?? null,
    createdAt: 1000,
    updatedAt: 1000,
    variants: [
      {
        id: variantId,
        productId,
        attributes: [],
        archivedAt: archived.variant ?? null,
        createdAt: 1100,
        updatedAt: 1100,
        presentations: presentations.map((presentation, index) => ({
          id: presentation.id,
          variantId,
          packagingType: presentation.packagingType,
          unitsPerPresentation: presentation.unitsPerPresentation,
          soldOnlyComplete: presentation.soldOnlyComplete ?? false,
          sellingPriceCentavos: null,
          costCentavos: null,
          archivedAt: presentation.archivedAt ?? null,
          createdAt: 1200 + index,
          updatedAt: 1200 + index,
        })),
      },
    ],
  };
}

function openingProduct(options: {
  productId?: string;
  variantId?: string;
  name?: string;
  sourceId?: string;
  targetId?: string;
  sourceUnits?: number;
  sourceSoldOnlyComplete?: boolean;
  sourcePackagingType?: "closed_packaging" | "loose_units";
  sourceArchivedAt?: number | null;
  targetArchivedAt?: number | null;
  includeTarget?: boolean;
  productArchivedAt?: number;
  variantArchivedAt?: number;
} = {}) {
  const presentations: Array<{
    id: string;
    packagingType: "closed_packaging" | "loose_units";
    unitsPerPresentation: number;
    soldOnlyComplete?: boolean;
    archivedAt?: number | null;
  }> = [
    {
      id: options.sourceId ?? "presentation-source",
      packagingType: options.sourcePackagingType ?? "closed_packaging",
      unitsPerPresentation: options.sourceUnits ?? 100,
      soldOnlyComplete: options.sourceSoldOnlyComplete ?? false,
      archivedAt: options.sourceArchivedAt ?? null,
    },
  ];
  if (options.includeTarget !== false) {
    presentations.push({
      id: options.targetId ?? "presentation-target",
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      archivedAt: options.targetArchivedAt ?? null,
    });
  }
  return productWithPresentations(
    options.productId ?? "product-opening",
    options.variantId ?? "variant-opening",
    options.name ?? "Globo abierto",
    presentations,
    { product: options.productArchivedAt, variant: options.variantArchivedAt },
  );
}

function stockValue(page: Page, term: string) {
  return page
    .locator("dl > div")
    .filter({ has: page.getByRole("term").filter({ hasText: term }) })
    .getByRole("definition");
}

async function expectAvailable(page: Page, available: string) {
  await expect(stockValue(page, "Disponible")).toHaveText(
    new RegExp(`^${available}\\s+(paquetes?|unidad(es)?|presentaci(ón|ones))(?![a-zó])`),
  );
}

async function expectStock(page: Page, onHand: string, reserved: string, available: string) {
  await expect(stockValue(page, "Existencia")).toHaveText(onHand);
  await expect(stockValue(page, "Reservado")).toHaveText(reserved);
  await expectAvailable(page, available);
}

async function movementRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter(
    (entry) => entry.method === "POST" && entry.url.includes("/movements"),
  );
}

async function openingRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter(
    (entry) => entry.method === "POST" && entry.url.includes("/openings"),
  );
}

async function inventoryListRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter((entry) => {
    if (entry.method !== "GET") {
      return false;
    }
    return new URL(entry.url).pathname === "/api/inventory/presentations";
  });
}

async function movementHistoryRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter((entry) => {
    if (entry.method !== "GET") {
      return false;
    }
    return /^\/api\/inventory\/presentations\/[^/]+\/movements$/.test(
      new URL(entry.url).pathname,
    );
  });
}

async function catalogProductRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter((entry) => {
    if (entry.method !== "GET") {
      return false;
    }
    return /^\/api\/catalog\/products\/[^/]+$/.test(new URL(entry.url).pathname);
  });
}

test("shows inventory navigation only for stock capabilities", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });
  await page.goto("/");

  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await page.getByRole("button", { name: "Opciones de cuenta: Mi perfil" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("lists presentations from the inventory endpoint without actions or cost", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES });

  await page.goto("/inventario");

  await expect(page.getByRole("heading", { name: "Inventario" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Inventario" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveAttribute(
    "href",
    "/inventario/presentation-1",
  );
  await expect(
    page.getByText("Talla: #5 · Color: Rojo · Diseño: Liso · Material: Látex"),
  ).toBeVisible();
  const stockRow = page.getByRole("row", { name: /Globo metálico/ });
  await expect(page.getByRole("columnheader")).toHaveText([
    "Producto",
    "Empaque",
    "Existencia",
    "Reservado",
    "Disponible",
    "Estado",
  ]);
  await expect(stockRow.getByRole("cell").nth(1)).toHaveText("8");
  await expect(stockRow.getByRole("cell").nth(2)).toHaveText("2");
  await expect(stockRow.getByRole("cell").nth(3)).toHaveText("6 paquetes de 100 unidades", {
    useInnerText: true,
  });
  await expect(stockRow.getByRole("cell").nth(4)).toHaveText("Con disponible");
  await expect(page.getByRole("link", { name: /Agregar stock/ })).toHaveCount(0);
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  const requests = await inventoryListRequests(page);
  expect(requests).toHaveLength(1);
  const listUrl = new URL(requests[0]?.url ?? "");
  expect(listUrl.searchParams.get("limit")).toBe("20");
  expect(listUrl.searchParams.has("query")).toBe(false);
  expect(listUrl.searchParams.has("includeArchived")).toBe(false);
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  expect(log.some((entry) => entry.method === "GET" && entry.url.includes("/stock"))).toBe(false);
  expect(
    log.some((entry) => entry.method === "GET" && entry.url.includes("/api/catalog/")),
  ).toBe(false);
});

test("shows manage actions for administration on the inventory list without cost", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario");

  await expect(
    page.getByRole("link", { name: /Agregar stock a Globo metálico/ }),
  ).toHaveAttribute("href", "/inventario/presentation-1#movimiento");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  expect(await catalogProductRequests(page)).toHaveLength(0);
});

test("shows the stock action at every width and opens the receipt form in view", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/inventario");
    const action = page.getByRole("link", { name: /Agregar stock a Globo metálico/ });
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute("href", "/inventario/presentation-1#movimiento");
    if (width === 390) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await action.click();
    await expect(page).toHaveURL(/\/inventario\/presentation-1#movimiento$/);
    await expect(page.getByRole("heading", { name: "Registrar movimiento" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Registrar movimiento" })).toBeInViewport();
    await expect(page.getByLabel("Tipo de movimiento")).toHaveValue("receipt");
  }
});

test("scrolls the delayed movement form into view from the list action hash", async ({ page }) => {
  const stockGate = deferred();
  await openInventoryApi(page, { profile: ADMIN, stockGates: [stockGate.promise] });
  await page.setViewportSize({ width: 390, height: 360 });

  await page.goto("/inventario");
  await page.getByRole("link", { name: /Agregar stock a Globo metálico/ }).click();
  await expect(page).toHaveURL(/\/inventario\/presentation-1#movimiento$/);
  await expect(page.getByText("Cargando stock…")).toBeVisible();
  stockGate.resolve();

  const heading = page.getByRole("heading", { name: "Registrar movimiento" });
  await expect(heading).toBeVisible();
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await heading.boundingBox())?.y ?? Number.POSITIVE_INFINITY)
    .toBeLessThan(160);
});

test("scrolls a directly loaded movement hash into view once without rescrolling after submit", async ({
  page,
}) => {
  const stockGate = deferred();
  await openInventoryApi(page, { profile: ADMIN, stockGates: [stockGate.promise] });
  await page.setViewportSize({ width: 390, height: 360 });

  await page.goto("/inventario/presentation-1#movimiento");
  await expect(page.getByText("Cargando stock…")).toBeVisible();
  stockGate.resolve();

  const heading = page.getByRole("heading", { name: "Registrar movimiento" });
  await expect(heading).toBeVisible();
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await heading.boundingBox())?.y ?? Number.POSITIVE_INFINITY)
    .toBeLessThan(160);

  await page.getByLabel("Cantidad").fill("1");
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page
    .getByRole("button", { name: "Registrar movimiento" })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("does not scroll the movement form without the movement hash", async ({ page }) => {
  const stockGate = deferred();
  await openInventoryApi(page, { profile: ADMIN, stockGates: [stockGate.promise] });
  await page.setViewportSize({ width: 390, height: 360 });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByText("Cargando stock…")).toBeVisible();
  stockGate.resolve();

  const heading = page.getByRole("heading", { name: "Registrar movimiento" });
  await expect(heading).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(heading).not.toBeInViewport();
});

test("hides cost and keeps stock information without costs:read", async ({ page }) => {
  await openInventoryApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["catalog:read", "stock:read", "stock:manage"],
    },
  });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expectAvailable(page, "6");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toBeVisible();
  expect(await catalogProductRequests(page)).toHaveLength(1);
  expect(await movementHistoryRequests(page)).toHaveLength(1);
});

test("never requests catalog cost without both costs:read and catalog:read", async ({ page }) => {
  await openInventoryApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["costs:read", "stock:read"],
    },
  });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expectAvailable(page, "6");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  expect(await catalogProductRequests(page)).toHaveLength(0);
});

test("denies direct inventory access for fulfillment and hides its navigation entry", async ({ page }) => {
  await openInventoryApi(page, { profile: FULFILLMENT });

  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Inventario" })).toHaveCount(0);

  await page.goto("/inventario");
  await expect(page.getByRole("heading", { name: "Inventario" })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar el inventario." }),
  ).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
});

test("shows a retryable error on a transient inventory list failure", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    failures: { inventoryListFailures: [503] },
  });

  await page.goto("/inventario");

  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar el inventario. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("shows the inventory denial when only stock access is denied", async ({ page }) => {
  await openInventoryApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
  });

  await page.goto("/inventario");

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "No tenés permiso para consultar el inventario." }),
  ).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
});

test("explains the empty inventory state and links to product creation with catalog:manage", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN, products: [] });

  await page.goto("/inventario");

  await expect(page.getByText("Todavía no hay presentaciones para consultar stock.")).toBeVisible();
  await expect(
    page.getByText("Primero debe existir un producto con al menos una presentación en el catálogo."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveAttribute(
    "href",
    "/catalogo/nuevo",
  );
  await expect(page.getByRole("link", { name: "Ir al catálogo" })).toHaveCount(0);
});

test("links an empty inventory to the catalog for readers without catalog:manage", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES, products: [] });

  await page.goto("/inventario");

  await expect(
    page.getByText("Primero debe existir un producto con al menos una presentación en el catálogo."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveCount(0);
});

test("hides catalog links in an empty inventory without catalog access", async ({ page }) => {
  await openInventoryApi(page, {
    profile: { roles: ["administration"], capabilities: ["stock:read"] },
    products: [],
  });

  await page.goto("/inventario");

  await expect(
    page.getByText("Primero debe existir un producto con al menos una presentación en el catálogo."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al catálogo" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Nuevo producto" })).toHaveCount(0);
});

test("searches inventory presentations, validates the query and shows filtered empty state", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Globo metálico", {}, 1000),
      presentationProduct("presentation-2", "Serpentina verde", {}, 1100),
      presentationProduct("presentation-3", "Producto archivado", { product: 1500 }, 1200),
    ],
  });

  await page.goto("/inventario");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);

  const initialRequests = await inventoryListRequests(page);
  expect(initialRequests).toHaveLength(1);
  const initialUrl = new URL(initialRequests[0]?.url ?? "");
  expect(initialUrl.searchParams.get("limit")).toBe("20");
  expect(initialUrl.searchParams.has("query")).toBe(false);
  expect(initialUrl.searchParams.has("includeArchived")).toBe(false);

  await page.getByLabel("Buscar producto o atributo").fill("serpentina");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  const searchRequests = await inventoryListRequests(page);
  const searchUrl = new URL(searchRequests[searchRequests.length - 1]?.url ?? "");
  expect(searchUrl.searchParams.get("query")).toBe("serpentina");
  expect(searchUrl.searchParams.get("limit")).toBe("20");
  await expect(page).toHaveURL(/\/inventario\?q=serpentina$/);

  const beforeInvalid = (await inventoryListRequests(page)).length;
  await page.getByLabel("Buscar producto o atributo").fill("x".repeat(101));
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
  expect((await inventoryListRequests(page)).length).toBe(beforeInvalid);

  await page.getByLabel("Buscar producto o atributo").fill("No existe");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText("No encontramos presentaciones con esos criterios.")).toBeVisible();
  expect(api.products).toHaveLength(3);
});

test("shows archived presentations marked only with Mostrar archivados", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    products: [
      presentationProduct("presentation-1", "Globo metálico"),
      presentationProduct("presentation-2", "Producto archivado", { product: 1500 }),
      presentationProduct("presentation-3", "Variante archivada", { variant: 1500 }),
      presentationProduct("presentation-4", "Presentación archivada", { presentation: 1500 }),
    ],
  });

  await page.goto("/inventario");
  for (const name of ["Producto archivado", "Variante archivada", "Presentación archivada"]) {
    await expect(page.getByRole("link", { name })).toHaveCount(0);
  }

  await page.getByLabel("Mostrar archivados").check();
  await page.getByRole("button", { name: "Buscar" }).click();
  for (const name of ["Producto archivado", "Variante archivada", "Presentación archivada"]) {
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toBeVisible();
    await expect(row.getByText("Archivado", { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(row.getByRole("link", { name: /Agregar stock/ })).toHaveCount(0);
  }
  const requests = await inventoryListRequests(page);
  const archivedUrl = new URL(requests[requests.length - 1]?.url ?? "");
  expect(archivedUrl.searchParams.get("includeArchived")).toBe("true");
  expect(archivedUrl.searchParams.get("limit")).toBe("20");

  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page.getByLabel("Mostrar archivados")).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Globo metálico", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);
});

test("loads inventory pages with limit and after until a short page", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES, products: manyPresentations(21) });

  await page.goto("/inventario");
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar más" })).toBeVisible();

  await page.getByRole("button", { name: "Cargar más" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);

  const requests = await inventoryListRequests(page);
  expect(requests).toHaveLength(2);
  const firstUrl = new URL(requests[0]?.url ?? "");
  const secondUrl = new URL(requests[1]?.url ?? "");
  expect(firstUrl.searchParams.get("limit")).toBe("20");
  expect(firstUrl.searchParams.has("after")).toBe(false);
  expect(secondUrl.searchParams.get("limit")).toBe("20");
  expect(secondUrl.searchParams.get("after")).toBe("presentation-20");
});

test("retries an inventory page after a transient failure", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: manyPresentations(21),
    failures: { inventoryListFailures: [null, 503] },
  });

  await page.goto("/inventario");
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cargar más" }).click();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos cargar más presentaciones. Intentá nuevamente." });
  await expect(alert).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toBeVisible();

  await alert.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);
  const requests = await inventoryListRequests(page);
  expect(requests).toHaveLength(3);
  expect(new URL(requests[1]?.url ?? "").searchParams.get("after")).toBe("presentation-20");
  expect(new URL(requests[2]?.url ?? "").searchParams.get("after")).toBe("presentation-20");
});

test("ignores a stale inventory page after a newer search", async ({ page }) => {
  const stalePageGate = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    products: manyPresentations(21),
    inventoryListGates: [undefined, stalePageGate.promise],
  });

  await page.goto("/inventario");
  await expect(page.getByRole("link", { name: "Producto 20", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cargar más" }).click();
  await expect.poll(async () => (await inventoryListRequests(page)).length).toBe(2);

  await page.getByLabel("Buscar producto o atributo").fill("Producto 21");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeVisible();

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("after=presentation-20") &&
      response.request().method() === "GET",
  );
  stalePageGate.resolve();
  await staleResponse;

  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Producto 1", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);
});

test("redirects to login when an inventory list session expires", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    failures: { inventoryListFailures: [401] },
  });

  await page.goto("/inventario");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
});

test("shows a not found state on a missing inventory presentation", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/no-existe");

  await expect(page.getByText("No encontramos la presentación solicitada.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Registrar movimiento" })).toHaveCount(0);
});

test("shows a retryable error on a transient detail stock failure", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { stockFailures: [503] },
  });

  await page.goto("/inventario/presentation-1");

  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar el stock. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expectAvailable(page, "6");
});

test("shows stock from the stock read before slow catalog cost arrives", async ({ page }) => {
  const catalogGate = deferred();
  await openInventoryApi(page, {
    profile: ADMIN,
    catalogGates: [catalogGate.promise],
  });

  await page.goto("/inventario/presentation-1");

  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(
    page.getByText("Talla: #5 · Color: Rojo · Diseño: Liso · Material: Látex"),
  ).toBeVisible();
  await expectStock(page, "8", "2", "6");
  await expect(page.getByText("Costo: Q 3.00")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toBeVisible();

  catalogGate.resolve();
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  const requests = await catalogProductRequests(page);
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]?.url ?? "").pathname).toBe("/api/catalog/products/product-1");
});

test("keeps the stock view when catalog cost loading fails", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { catalogFailures: [503] },
  });

  await page.goto("/inventario/presentation-1");

  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expectAvailable(page, "6");
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "No pudimos" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toBeVisible();
  expect(await catalogProductRequests(page)).toHaveLength(1);
});

test("shows newest-first movement history with all kinds and no staff data", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    initialMovements: [
      movement("seed-1", "presentation-1", "receipt", 5, 100, {
        reason: "Reposición",
        actorId: "secret-staff",
      }),
      movement("seed-2", "presentation-1", "adjustment", 2, 200, {
        direction: "decrease",
        reason: "Merma",
        actorId: "secret-staff",
      }),
      movement("seed-3", "presentation-1", "reservation", 3, 300),
      movement("seed-4", "presentation-1", "reservation_release", 1, 400, {
        reason: "Liberación",
      }),
    ],
  });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByRole("heading", { name: "Historial de movimientos" })).toBeVisible();
  const items = page
    .getByRole("region", { name: "Historial de movimientos" })
    .locator("ol li");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText("Liberación de reserva");
  await expect(items.nth(0)).toContainText("Reservado -1");
  await expect(items.nth(0)).toContainText("Motivo: Liberación");
  await expect(items.nth(1)).toContainText("Reserva");
  await expect(items.nth(1)).toContainText("Reservado +3");
  await expect(items.nth(1)).toContainText("Motivo: Sin motivo");
  await expect(items.nth(2)).toContainText("Ajuste");
  await expect(items.nth(2)).toContainText("-2");
  await expect(items.nth(2)).toContainText("Motivo: Merma");
  await expect(items.nth(3)).toContainText("Recepción");
  await expect(items.nth(3)).toContainText("+5");
  await expect(items.nth(3)).toContainText("Motivo: Reposición");
  await expect(items.locator("time")).toHaveCount(4);
  await expect(page.getByText("secret-staff")).toHaveCount(0);
  const requests = await movementHistoryRequests(page);
  expect(requests).toHaveLength(1);
  const historyUrl = new URL(requests[0]?.url ?? "");
  expect(historyUrl.searchParams.get("limit")).toBe("20");
  expect(historyUrl.searchParams.has("after")).toBe(false);
});

test("loads more movement history pages with limit and after", async ({ page }) => {
  const initialMovements = Array.from({ length: 21 }, (_, index) => {
    const number = index + 1;
    return movement(`seed-${number}`, "presentation-1", "receipt", number, 100 + number, {
      reason: `Motivo ${number}`,
    });
  });
  await openInventoryApi(page, { profile: SALES, initialMovements });

  await page.goto("/inventario/presentation-1");
  const items = page
    .getByRole("region", { name: "Historial de movimientos" })
    .locator("ol li");
  await expect(items).toHaveCount(20);
  await expect(items.nth(0)).toContainText("Motivo 21");
  await expect(items.nth(19)).toContainText("Motivo 2");
  await expect(page.getByText("Motivo: Motivo 1", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar más" })).toBeVisible();

  await page.getByRole("button", { name: "Cargar más" }).click();
  await expect(items).toHaveCount(21);
  await expect(items.nth(20)).toContainText("Motivo 1");
  await expect(page.getByRole("button", { name: "Cargar más" })).toHaveCount(0);

  const requests = await movementHistoryRequests(page);
  expect(requests).toHaveLength(2);
  const firstUrl = new URL(requests[0]?.url ?? "");
  const secondUrl = new URL(requests[1]?.url ?? "");
  expect(firstUrl.searchParams.get("limit")).toBe("20");
  expect(firstUrl.searchParams.has("after")).toBe(false);
  expect(secondUrl.searchParams.get("limit")).toBe("20");
  expect(secondUrl.searchParams.get("after")).toBe("seed-2");
});

test("shows a retryable movement history error independent from the stock view", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    failures: { movementHistoryFailures: [503] },
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos cargar los movimientos. Intentá nuevamente." });
  await expect(alert).toBeVisible();
  await expect(page.getByText("No pudimos cargar el stock. Intentá nuevamente.")).toHaveCount(0);

  await alert.getByRole("button", { name: "Reintentar" }).click();
  await expect(
    page.getByText("Todavía no hay movimientos registrados para esta presentación."),
  ).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("maps movement history denial, not found and session expiry", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    failures: { movementHistoryFailures: [403, 404, 401] },
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  await expect(
    page.getByText("No tenés permiso para consultar los movimientos de esta presentación."),
  ).toBeVisible();

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  await expect(page.getByText("No encontramos la presentación solicitada.")).toBeVisible();

  await page.goto("/inventario/presentation-1");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("keeps the newest movement history when refresh responses resolve out of order", async ({ page }) => {
  const firstRefresh = deferred();
  const secondRefresh = deferred();
  await openInventoryApi(page, {
    profile: ADMIN,
    movementHistoryGates: [undefined, firstRefresh.promise, secondRefresh.promise],
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  await expect(
    page.getByText("Todavía no hay movimientos registrados para esta presentación."),
  ).toBeVisible();

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect.poll(async () => (await movementHistoryRequests(page)).length).toBe(2);

  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect.poll(async () => (await movementHistoryRequests(page)).length).toBe(3);
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();

  secondRefresh.resolve();
  const items = page
    .getByRole("region", { name: "Historial de movimientos" })
    .locator("ol li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("+2");
  await expect(items.nth(1)).toContainText("+1");

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/inventory/presentations/presentation-1/movements") &&
      response.request().method() === "GET",
  );
  firstRefresh.resolve();
  await staleResponse;
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("+2");
  await expect(items.nth(1)).toContainText("+1");
});

test("denies detail stock access when stock:read is missing", async ({ page }) => {
  await openInventoryApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
  });

  await page.goto("/inventario/presentation-1");

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "No tenés permiso para consultar el stock de esta presentación." }),
  ).toBeVisible();
  await expect(page.getByRole("term").filter({ hasText: "Disponible" })).toHaveCount(0);
});

test("records a receipt movement and updates the displayed stock and history", async ({ page }) => {
  const api = await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  await expectStock(page, "8", "2", "6");
  await expect(
    page.getByText("Todavía no hay movimientos registrados para esta presentación."),
  ).toBeVisible();

  await page.getByLabel("Cantidad").fill("5");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  await expectStock(page, "13", "2", "11");
  const historyItem = page.locator("ol li").filter({ hasText: "Recepción" });
  await expect(historyItem).toContainText("+5");
  await expect(historyItem).toContainText("Motivo: Sin motivo");
  const historyRequests = await movementHistoryRequests(page);
  expect(historyRequests.length).toBeGreaterThanOrEqual(2);
  const lastHistoryUrl = new URL(historyRequests[historyRequests.length - 1]?.url ?? "");
  expect(lastHistoryUrl.searchParams.has("after")).toBe(false);
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.credentials).toBe("include");
  expect(requests[0]?.body).toBe(JSON.stringify({ kind: "receipt", quantity: 5 }));
  const key = requests[0]?.headers["idempotency-key"] ?? "";
  expect(key).toMatch(UUID_PATTERN);
  expect(api.movements).toHaveLength(1);
  expect(api.movements[0]?.quantity).toBe(5);
});

test("validates adjustment reason and rejects non-integer quantities without rounding", async ({ page }) => {
  const api = await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Tipo de movimiento").selectOption("adjustment");
  await page.getByLabel("Dirección del ajuste").selectOption("decrease");
  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Ingresá el motivo del ajuste.")).toBeVisible();
  expect(await movementRequests(page)).toHaveLength(0);

  await page.getByLabel("Motivo").fill("Merma");
  await page.getByLabel("Cantidad").fill("1.5");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Ingresá una cantidad entera mayor a 0.")).toBeVisible();
  expect(await movementRequests(page)).toHaveLength(0);

  await page.getByLabel("Cantidad").fill("0");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Ingresá una cantidad entera mayor a 0.")).toBeVisible();
  expect(await movementRequests(page)).toHaveLength(0);

  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  await expectStock(page, "6", "2", "4");
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.body ? JSON.parse(requests[0].body) : null).toEqual({
    kind: "adjustment",
    quantity: 2,
    direction: "decrease",
    reason: "Merma",
  });
  expect(api.movements).toHaveLength(1);
});

test("offers only receipt and adjustment movement types", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/presentation-1");
  const kind = page.getByLabel("Tipo de movimiento");
  const options = kind.locator("option");

  await expect(options).toHaveCount(2);
  await expect(kind.locator("option[value='receipt']")).toHaveText("Recepción");
  await expect(kind.locator("option[value='adjustment']")).toHaveText("Ajuste");
  await expect(kind.locator("option[value='reservation']")).toHaveCount(0);
  await expect(kind.locator("option[value='reservation_release']")).toHaveCount(0);
});

test("maps the adjustment stock conflict to its specific message", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Tipo de movimiento").selectOption("adjustment");
  await page.getByLabel("Dirección del ajuste").selectOption("decrease");
  await page.getByLabel("Cantidad").fill("7");
  await page.getByLabel("Motivo").fill("Merma");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "El ajuste dejaría el stock por debajo de lo reservado." }),
  ).toBeVisible();
  await expectStock(page, "8", "2", "6");
});

test("uses neutral copy for generic conflicts and handles idempotency key conflicts", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: {
      movementFailures: [
        { status: 409, message: "Conflict" },
        { status: 409, message: "Something unexpected" },
        { status: 409, message: "Idempotency key already used with a different request" },
      ],
    },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("1");

  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos registrar el movimiento. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({
        hasText:
          "Ya usamos esta clave de idempotencia para otro movimiento. Cambiá los datos para registrar uno nuevo.",
      }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(4);
  const keys = requests.map((entry) => entry.headers["idempotency-key"]);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[1]).toBe(keys[2]);
  expect(keys[3]).not.toBe(keys[2]);
  for (const key of keys) {
    expect(key).toMatch(UUID_PATTERN);
  }
});

test("shows contract validation feedback on a rejected movement", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [400] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("3");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá los datos del movimiento." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/inventario\/presentation-1$/);
  await expect(page.getByLabel("Cantidad")).toHaveValue("3");

  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).toBe(requests[1]?.headers["idempotency-key"]);
});

test("shows a denial when movement recording is forbidden", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [403] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para registrar movimientos." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/inventario\/presentation-1$/);
});

test("redirects to login when a movement session expires", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [401] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("maps a movement 404 to the not found state", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [404] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(page.getByText("No encontramos la presentación solicitada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toHaveCount(0);
});

test("retries an ambiguous movement with the same idempotency key without duplicating it", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({
        hasText:
          "No pudimos confirmar si se registró el movimiento. Reintentá; la misma clave evita duplicados.",
      }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar movimiento" }).click();

  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  await expectStock(page, "12", "2", "10");
  const firstHistoryItem = page.locator("ol li").filter({ hasText: "Recepción" });
  await expect(firstHistoryItem).toHaveCount(1);
  await expect(firstHistoryItem).toContainText("+4");
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).toBe(requests[1]?.headers["idempotency-key"]);
  expect(requests[0]?.body).toBe(requests[1]?.body);
  expect(api.movements).toHaveLength(1);

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expectStock(page, "13", "2", "11");
  await expect(page.locator("ol li").filter({ hasText: "Recepción" })).toHaveCount(2);
  const afterNewIntent = await movementRequests(page);
  expect(afterNewIntent).toHaveLength(3);
  expect(afterNewIntent[2]?.headers["idempotency-key"]).not.toBe(
    afterNewIntent[0]?.headers["idempotency-key"],
  );
  expect(api.movements).toHaveLength(2);
});

test("refreshes movement history after checking stock for an ambiguous movement", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-1");
  await expect(
    page.getByText("Todavía no hay movimientos registrados para esta presentación."),
  ).toBeVisible();
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();
  expect(api.movements).toHaveLength(1);
  await expect(
    page.getByText("Todavía no hay movimientos registrados para esta presentación."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Revisar stock actual" }).click();
  await expectStock(page, "12", "2", "10");
  const historyItem = page.locator("ol li").filter({ hasText: "Recepción" });
  await expect(historyItem).toHaveCount(1);
  await expect(historyItem).toContainText("+4");
  expect(await movementHistoryRequests(page)).toHaveLength(2);
});

test("retries a stalled movement with the same idempotency key", async ({ page }) => {
  test.setTimeout(20_000);
  const api = await openInventoryApi(page, { profile: ADMIN, stallMovement: true });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({
        hasText: UNCERTAIN_MOVEMENT_MESSAGE,
      }),
  ).toBeVisible({ timeout: 8_000 });
  await page.getByRole("button", { name: "Reintentar movimiento" }).click();

  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  await expectStock(page, "12", "2", "10");
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).toBe(requests[1]?.headers["idempotency-key"]);
  expect(api.movements).toHaveLength(1);
});

test("locks movement fields while an ambiguous outcome is unresolved", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();
  await expect(page.getByLabel("Tipo de movimiento")).toBeDisabled();
  await expect(page.getByLabel("Cantidad")).toBeDisabled();
  await expect(page.getByLabel("Motivo")).toBeDisabled();
  await expect(page.getByLabel("Cantidad")).toHaveValue("4");
  await expect(page.getByRole("button", { name: "Reintentar movimiento" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Revisar stock actual" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Descartar y empezar de nuevo" })).toHaveCount(0);
});

test("requires checking stock and confirming before discarding an uncertain movement", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Descartar y empezar de nuevo" })).toHaveCount(0);

  await page.getByRole("button", { name: "Revisar stock actual" }).click();
  await expectStock(page, "12", "2", "10");

  const discard = page.getByRole("button", { name: "Descartar y empezar de nuevo" });
  await expect(discard).toBeVisible();
  await discard.click();
  const confirmation =
    "El movimiento anterior puede haberse registrado igual. ¿Descartar y empezar de nuevo?";
  await expect(page.getByText(confirmation)).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText(confirmation)).toHaveCount(0);
  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();
  await expect(page.getByLabel("Cantidad")).toBeDisabled();
  await expect(page.getByLabel("Cantidad")).toHaveValue("4");
  expect(api.movements).toHaveLength(1);

  await discard.click();
  await page.getByRole("button", { name: "Confirmar descarte" }).click();
  await expect(page.getByText(confirmation)).toHaveCount(0);
  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Cantidad")).toBeEnabled();
  await expect(page.getByLabel("Cantidad")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toBeVisible();
  expect(api.movements).toHaveLength(1);

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  expect(api.movements.map((movement) => movement.quantity)).toEqual([4, 1]);
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).not.toBe(
    requests[1]?.headers["idempotency-key"],
  );
});

test("prevents a retry from overtaking an in-flight stock check", async ({ page }) => {
  const stockCheckGate = deferred();
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: {
      movementFailures: [
        { status: 503, apply: true },
        { status: 503, apply: true },
      ],
    },
    stockGatesByPresentation: {
      "presentation-1": [undefined, stockCheckGate.promise],
    },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("4");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Revisar stock actual" }).click();
  const retry = page.getByRole("button", { name: "Reintentar movimiento" });
  await expect(retry).toBeDisabled();
  await expect(page.getByRole("button", { name: "Revisando stock…" })).toBeDisabled();
  await page.locator("form[aria-label='Registrar movimiento']").evaluate((form) => {
    (form as HTMLFormElement).requestSubmit();
  });
  expect(await movementRequests(page)).toHaveLength(1);

  stockCheckGate.resolve();
  await expectStock(page, "12", "2", "10");
  await expect(page.getByRole("button", { name: "Descartar y empezar de nuevo" })).toBeVisible();
  expect(await movementRequests(page)).toHaveLength(1);
  expect(api.movements).toHaveLength(1);
});

test("does not duplicate the movement in the mock after discarding an uncertain result", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: { movementFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-1");
  await page.getByLabel("Cantidad").fill("3");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_MOVEMENT_MESSAGE }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Revisar stock actual" }).click();
  await expectStock(page, "11", "2", "9");
  await page.getByRole("button", { name: "Descartar y empezar de nuevo" }).click();
  await page.getByRole("button", { name: "Confirmar descarte" }).click();

  await expect(page.getByText("Movimiento registrado.")).toHaveCount(0);
  expect(api.movements).toHaveLength(1);
  expect(api.movements[0]?.quantity).toBe(3);
  expect(await movementRequests(page)).toHaveLength(1);
  await expectStock(page, "11", "2", "9");
});

test("shows a saved notice with retry when the post-movement stock refresh fails", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { stockFailures: [null, 503] },
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expectStock(page, "8", "2", "6");

  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expectStock(page, "10", "2", "8");
  await expect(notice).toHaveCount(0);
});

test("keeps the newest stock snapshot when refresh responses resolve out of order", async ({ page }) => {
  const firstRefresh = deferred();
  const secondRefresh = deferred();
  await openInventoryApi(page, {
    profile: ADMIN,
    stockGates: [undefined, firstRefresh.promise, secondRefresh.promise],
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();

  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();

  secondRefresh.resolve();
  await expectStock(page, "11", "2", "9");

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/inventory/presentations/presentation-1/stock") &&
      response.request().method() === "GET",
  );
  firstRefresh.resolve();
  await staleResponse;

  await expectStock(page, "11", "2", "9");
});

test("inventory route shows no protected content while the guard is unresolved", async ({ page }) => {
  const gate = deferred();
  await openInventoryApi(page, { profile: ADMIN, sessionGate: gate.promise });

  const navigation = page.goto("/inventario");
  await expect(page.getByRole("status")).toContainText("Verificando acceso");
  await expect(page.getByRole("heading", { name: "Inventario" })).toHaveCount(0);
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
  gate.resolve();
  await navigation;
  await expect(page.getByRole("heading", { name: "Inventario" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico", exact: true })).toBeVisible();
});

test("hides archived records from the inventory overview using the default listing", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Globo metálico"),
      presentationProduct("presentation-2", "Producto archivado", { product: 1500 }),
      presentationProduct("presentation-3", "Variante archivada", { variant: 1500 }),
      presentationProduct("presentation-4", "Presentación archivada", { presentation: 1500 }),
    ],
    stock: {
      "presentation-1": { onHand: 8, reserved: 2 },
      "presentation-2": { onHand: 1, reserved: 0 },
      "presentation-3": { onHand: 1, reserved: 0 },
      "presentation-4": { onHand: 1, reserved: 0 },
    },
  });

  await page.goto("/inventario");

  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Producto archivado" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Variante archivada" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Presentación archivada" })).toHaveCount(0);
  const listRequests = await inventoryListRequests(page);
  expect(listRequests).toHaveLength(1);
  const listUrl = new URL(listRequests[0]?.url ?? "");
  expect(listUrl.searchParams.has("includeArchived")).toBe(false);
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  expect(log.some((entry) => entry.method === "GET" && entry.url.includes("/stock"))).toBe(false);
  expect(
    log.some((entry) => entry.method === "GET" && entry.url.includes("/api/catalog/")),
  ).toBe(false);
});

test("keeps archived presentations readable with history and hides the movement form", async ({ page }) => {
  const products = [
    presentationProduct("presentation-1", "Presentación archivada", { presentation: 1500 }, 1000),
    presentationProduct("presentation-2", "Variante archivada", { variant: 1500 }, 1100),
    presentationProduct("presentation-3", "Producto archivado", { product: 1500 }, 1200),
  ];
  const initialMovements: MockMovement[] = products.map((product, index) => {
    const presentationId = product.variants[0]?.presentations[0]?.id ?? "";
    return movement(`seed-${index + 1}`, presentationId, "receipt", index + 1, 100 + index, {
      reason: `Motivo archivado ${index + 1}`,
    });
  });
  await openInventoryApi(page, {
    profile: ADMIN,
    products,
    initialMovements,
    stock: {
      "presentation-1": { onHand: 4, reserved: 1 },
      "presentation-2": { onHand: 5, reserved: 1 },
      "presentation-3": { onHand: 6, reserved: 1 },
    },
  });

  const cases = [
    { id: "presentation-1", name: "Presentación archivada", reason: "Motivo archivado 1" },
    { id: "presentation-2", name: "Variante archivada", reason: "Motivo archivado 2" },
    { id: "presentation-3", name: "Producto archivado", reason: "Motivo archivado 3" },
  ];
  for (const item of cases) {
    await page.goto(`/inventario/${item.id}`);
    await expect(page.getByRole("heading", { name: item.name })).toBeVisible();
    await expect(page.getByText("Archivado", { exact: true })).toBeVisible();
    await expect(stockValue(page, "Existencia")).toBeVisible();
    await expect(page.getByText(item.reason)).toBeVisible();
    await expect(
      page.getByText("Esta presentación está archivada y no admite movimientos de stock."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Registrar movimiento" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Registrar movimiento" })).toHaveCount(0);
  }
});

test("shows archived movement conflict copy without offering a retry", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    failures: {
      movementFailures: [{ status: 409, message: "Catalog presentation is archived" }],
    },
  });

  await page.goto("/inventario/presentation-1");
  await expectAvailable(page, "6");
  await page.getByLabel("Cantidad").fill("5");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "La presentación está archivada y no admite movimientos de stock." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reintentar movimiento" })).toHaveCount(0);
  await expect(page.getByLabel("Cantidad")).toBeDisabled();
  expect(api.movements).toHaveLength(0);
  expect(await movementRequests(page)).toHaveLength(1);
});

test("records a package opening and refreshes stock and history with its label", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [openingProduct()],
    stock: {
      "presentation-source": { onHand: 2, reserved: 0 },
      "presentation-target": { onHand: 0, reserved: 0 },
    },
  });

  await page.goto("/inventario/presentation-source");
  await expect(page.getByRole("heading", { name: "Globo abierto" })).toBeVisible();
  await expectStock(page, "2", "0", "2");
  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  const target = page.getByLabel("Presentación de destino");
  await expect(target).toHaveValue("presentation-target");
  await page.getByLabel("Paquetes a abrir").fill("1");
  await expect(page.getByText("1 paquete menos, 100 unidades sueltas más.")).toBeVisible();

  await page.getByRole("button", { name: "Abrir paquetes" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Apertura registrada" }),
  ).toContainText("1 paquete menos, 100 unidades sueltas más");
  await expectStock(page, "1", "0", "1");
  const historyItem = page.locator("ol li").filter({ hasText: "Apertura de empaque" });
  await expect(historyItem).toHaveCount(1);
  await expect(historyItem).toContainText("-1");
  await expect(historyItem).not.toContainText("Motivo: Apertura de empaque");
  const historyRequests = await movementHistoryRequests(page);
  expect(historyRequests.length).toBeGreaterThanOrEqual(2);
  const requests = await openingRequests(page);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.credentials).toBe("include");
  expect(requests[0]?.body).toBe(
    JSON.stringify({ targetPresentationId: "presentation-target", quantity: 1 }),
  );
  expect(requests[0]?.headers["idempotency-key"] ?? "").toMatch(UUID_PATTERN);
  expect(api.movements).toHaveLength(2);
  expect(api.movements[0]).toMatchObject({
    presentationId: "presentation-source",
    kind: "adjustment",
    direction: "decrease",
    quantity: 1,
    reason: "Apertura de empaque",
  });
  expect(api.movements[1]).toMatchObject({
    presentationId: "presentation-target",
    kind: "adjustment",
    direction: "increase",
    quantity: 100,
    reason: "Apertura de empaque",
  });
  expect(api.movements[0]?.openingId).toBeTruthy();
  expect(api.movements[0]?.openingId).toBe(api.movements[1]?.openingId);
});

test("requires choosing between multiple loose unit targets", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    products: [
      productWithPresentations("product-multi", "variant-multi", "Globo múltiple", [
        {
          id: "presentation-source",
          packagingType: "closed_packaging",
          unitsPerPresentation: 100,
        },
        {
          id: "presentation-loose-a",
          packagingType: "loose_units",
          unitsPerPresentation: 1,
          soldOnlyComplete: false,
        },
        {
          id: "presentation-loose-b",
          packagingType: "loose_units",
          unitsPerPresentation: 1,
          soldOnlyComplete: true,
        },
      ]),
    ],
    stock: {
      "presentation-source": { onHand: 2, reserved: 0 },
      "presentation-loose-a": { onHand: 0, reserved: 0 },
      "presentation-loose-b": { onHand: 0, reserved: 0 },
    },
  });

  await page.goto("/inventario/presentation-source");
  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  const target = page.getByLabel("Presentación de destino");
  await expect(target).toHaveValue("");
  await expect(target.locator("option")).toHaveCount(3);
  await expect(target.locator("option[value='']")).toHaveText("Elegí una presentación");
  const labels = await target.locator("option").allTextContents();
  expect(new Set(labels).size).toBe(3);

  await page.getByLabel("Paquetes a abrir").fill("1");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();
  await expect(page.getByText("Elegí la presentación de destino.")).toBeVisible();
  expect(await openingRequests(page)).toHaveLength(0);

  await target.selectOption("presentation-loose-b");
  await expect(target).toHaveValue("presentation-loose-b");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Apertura registrada" }),
  ).toBeVisible();
  const requests = await openingRequests(page);
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0]?.body ?? "{}")).toEqual({
    targetPresentationId: "presentation-loose-b",
    quantity: 1,
  });
});

test("shows package opening guidance when the variant has no loose unit target", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    products: [
      openingProduct({
        productId: "product-guide",
        variantId: "variant-guide",
        name: "Globo cerrado",
        sourceId: "presentation-guide",
        includeTarget: false,
      }),
    ],
    stock: { "presentation-guide": { onHand: 2, reserved: 0 } },
  });

  await page.goto("/inventario/presentation-guide");

  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  await expect(
    page.getByText(
      "Esta variante necesita una presentación de unidades sueltas de 1 unidad en el catálogo para abrir paquetes.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver producto en el catálogo" })).toHaveAttribute(
    "href",
    "/catalogo/product-guide",
  );
  await expect(page.getByRole("button", { name: "Abrir paquetes" })).toHaveCount(0);
});

test("does not offer package opening for ineligible presentations", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    products: [
      openingProduct({
        productId: "product-sold",
        variantId: "variant-sold",
        name: "Venta solo completa",
        sourceId: "presentation-sold",
        targetId: "presentation-sold-target",
        sourceSoldOnlyComplete: true,
      }),
      openingProduct({
        productId: "product-loose",
        variantId: "variant-loose",
        name: "Ya suelto",
        sourceId: "presentation-loose",
        sourcePackagingType: "loose_units",
        includeTarget: false,
      }),
      openingProduct({
        productId: "product-archived",
        variantId: "variant-archived",
        name: "Archivado",
        sourceId: "presentation-archived",
        targetId: "presentation-archived-target",
        sourceArchivedAt: 1500,
      }),
    ],
    stock: {
      "presentation-sold": { onHand: 2, reserved: 0 },
      "presentation-loose": { onHand: 2, reserved: 0 },
      "presentation-archived": { onHand: 2, reserved: 0 },
    },
  });

  for (const presentationId of [
    "presentation-sold",
    "presentation-loose",
    "presentation-archived",
  ]) {
    await page.goto(`/inventario/${presentationId}`);
    await expect(page.getByRole("term").filter({ hasText: "Disponible" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Abrir paquetes" })).toHaveCount(0);
  }
  expect(await openingRequests(page)).toHaveLength(0);
});

test("does not offer package opening without stock:manage", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: [openingProduct()],
    stock: { "presentation-source": { onHand: 2, reserved: 0 } },
  });

  await page.goto("/inventario/presentation-source");

  await expect(page.getByRole("heading", { name: "Globo abierto" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Abrir paquetes" })).toHaveCount(0);
  await expect(
    page.getByText("Solo Administración puede registrar movimientos de stock."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Registrar movimiento" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar movimiento" })).toHaveCount(0);
  expect(await openingRequests(page)).toHaveLength(0);
});

test("limits package opening by available stock and shows the insufficient stock conflict", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [openingProduct()],
    stock: {
      "presentation-source": { onHand: 2, reserved: 0 },
      "presentation-target": { onHand: 0, reserved: 0 },
    },
    failures: {
      openingFailures: [
        { status: 409, message: "Available stock cannot cover the package opening" },
      ],
    },
  });

  await page.goto("/inventario/presentation-source");
  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  await page.getByLabel("Paquetes a abrir").fill("3");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();

  await expect(page.getByText("Solo hay 2 paquetes disponibles para abrir.")).toBeVisible();
  expect(await openingRequests(page)).toHaveLength(0);

  await page.getByLabel("Paquetes a abrir").fill("2");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "El stock disponible no alcanza para abrir esa cantidad de paquetes." }),
  ).toBeVisible();
  await expectStock(page, "2", "0", "2");
  expect(await openingRequests(page)).toHaveLength(1);
  expect(api.movements).toHaveLength(0);
});

test("refreshes available stock after insufficient stock conflict and keeps the error", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [openingProduct()],
    stock: {
      "presentation-source": { onHand: 2, reserved: 0 },
      "presentation-target": { onHand: 0, reserved: 0 },
    },
    failures: {
      openingFailures: [
        {
          status: 409,
          message: "Available stock cannot cover the package opening",
          stock: { "presentation-source": { onHand: 1, reserved: 0 } },
        },
      ],
    },
  });

  await page.goto("/inventario/presentation-source");
  await expectStock(page, "2", "0", "2");
  await page.getByLabel("Paquetes a abrir").fill("2");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();

  const conflict = page
    .getByRole("alert")
    .filter({ hasText: "El stock disponible no alcanza para abrir esa cantidad de paquetes." });
  await expect(conflict).toBeVisible();
  await expectStock(page, "1", "0", "1");
  await expect(page.getByText("Disponible para abrir: 1 paquete.")).toBeVisible();
  await expect(conflict).toBeVisible();
  expect(api.movements).toHaveLength(0);
});

test("retries catalog load failure for package opening targets", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [openingProduct()],
    stock: {
      "presentation-source": { onHand: 2, reserved: 0 },
      "presentation-target": { onHand: 0, reserved: 0 },
    },
    failures: { catalogFailures: [503] },
  });

  await page.goto("/inventario/presentation-source");
  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No se pudieron cargar las presentaciones de destino. Intentá nuevamente." });
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Reintentar" }).click();

  await expect(page.getByLabel("Presentación de destino")).toHaveValue(
    "presentation-target",
  );
  expect(api.products).toHaveLength(1);
});

test("explains missing catalog permission for package opening", async ({ page }) => {
  await openInventoryApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["stock:read", "stock:manage"],
    },
    products: [openingProduct()],
    stock: { "presentation-source": { onHand: 2, reserved: 0 } },
  });

  await page.goto("/inventario/presentation-source");

  await expect(page.getByRole("heading", { name: "Abrir paquetes" })).toBeVisible();
  await expect(
    page
      .getByRole("alert")
      .filter({
        hasText:
          "No tenés permiso para consultar el catálogo y elegir el destino de la apertura.",
      }),
  ).toBeVisible();
  await expect(page.getByLabel("Presentación de destino")).toHaveCount(0);
  expect(await catalogProductRequests(page)).toHaveLength(0);
});

test("retries an uncertain package opening with the same idempotency key", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [openingProduct()],
    stock: {
      "presentation-source": { onHand: 3, reserved: 0 },
      "presentation-target": { onHand: 0, reserved: 0 },
    },
    failures: { openingFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/inventario/presentation-source");
  await page.getByLabel("Paquetes a abrir").fill("1");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: UNCERTAIN_OPENING_MESSAGE }),
  ).toBeVisible();
  await expect(page.getByLabel("Paquetes a abrir")).toBeDisabled();
  await expect(page.getByLabel("Presentación de destino")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Reintentar apertura" })).toBeEnabled();
  await page.getByRole("button", { name: "Reintentar apertura" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Apertura registrada" }),
  ).toBeVisible();
  await expectStock(page, "2", "0", "2");
  expect(api.movements).toHaveLength(2);
  const requests = await openingRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).toBe(
    requests[1]?.headers["idempotency-key"],
  );
  expect(requests[0]?.body).toBe(requests[1]?.body);

  await page.getByLabel("Paquetes a abrir").fill("1");
  await page.getByRole("button", { name: "Abrir paquetes" }).click();
  await expectStock(page, "1", "0", "1");
  const afterNewIntent = await openingRequests(page);
  expect(afterNewIntent).toHaveLength(3);
  expect(afterNewIntent[2]?.headers["idempotency-key"]).not.toBe(
    afterNewIntent[0]?.headers["idempotency-key"],
  );
  expect(api.movements).toHaveLength(4);
});

function sizedProduct(
  presentationId: string,
  name: string,
  packagingType: "closed_packaging" | "loose_units",
  unitsPerPresentation: number,
  createdAt: number,
) {
  const product = presentationProduct(presentationId, name, {}, createdAt);
  return {
    ...product,
    variants: product.variants.map((variant) => ({
      ...variant,
      presentations: variant.presentations.map((presentation) => ({
        ...presentation,
        packagingType,
        unitsPerPresentation,
      })),
    })),
  };
}

const LONG_NAME = "Globo metálico gigante con forma de número para cumpleaños Supercalifragilisticoexpialidoso";

function wideProducts() {
  const seed = createSeedInventory();
  return [
    ...seed.map((product) => ({ ...product, name: LONG_NAME })),
    sizedProduct("presentation-2", "Serpentina", "loose_units", 1, 1300),
  ];
}

const WIDE_STOCK = {
  "presentation-1": { onHand: 1130, reserved: 6 },
  "presentation-2": { onHand: 1162, reserved: 0 },
};

for (const [role, profile] of [
  ["sales", SALES],
  ["administration", ADMIN],
] as const) {
  for (const width of [320, 390, 820, 1024, 1180, 1218, 1280, 1440]) {
    test(`shows product and available together at ${width}px for ${role}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openInventoryApi(page, { profile, products: wideProducts(), stock: WIDE_STOCK });

      await page.goto("/inventario");
      const link = page.getByRole("link", { name: LONG_NAME, exact: true });
      await expect(link).toBeVisible();
      const row = page.getByRole("row").filter({ has: link });
      const available = row.getByText("1124", { exact: true });
      for (const target of [link, available]) {
        await expect(target).toBeInViewport({ ratio: 1 });
      }
      await expect(row.getByText("Con disponible").filter({ visible: true })).toHaveCount(1);
      await expect(row.getByText(/Empaque cerrado/).filter({ visible: true })).toHaveCount(1);
      await expect(page.getByRole("table")).toHaveCount(1);
      const overflow = await page
        .getByRole("region", { name: "Existencias por presentación" })
        .evaluate((region) => region.scrollWidth - region.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const clipped = await page.getByRole("table").evaluate((table) =>
        [...table.querySelectorAll("th, td, a")]
          .map((element) => element.getBoundingClientRect())
          .filter((box) => box.width > 0 && box.right > window.innerWidth).length,
      );
      expect(clipped).toBe(0);
    });
  }
}

test("keeps only product and available columns in a narrow container", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario");

  await expect(page.getByRole("link", { name: "Globo metálico", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveText(["Producto", "Disponible"]);
  await expect(page.getByRole("row", { name: /Globo metálico/ }).getByRole("cell")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /Agregar stock a Globo metálico/ })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("names the unit of available stock in the list and the detail", async ({ page }) => {
  const cases = [
    ["presentation-1", "Cajas", "closed_packaging", 100, 1124, "1124 paquetes de 100 unidades"],
    ["presentation-2", "Caja única", "closed_packaging", 1, 1, "1 paquete de 1 unidad"],
    ["presentation-3", "Sueltos", "loose_units", 1, 1162, "1162 unidades"],
    ["presentation-4", "Suelto", "loose_units", 1, 1, "1 unidad"],
    ["presentation-5", "Decenas", "loose_units", 10, 0, "0 presentaciones de 10 unidades"],
    ["presentation-6", "Decena", "loose_units", 10, 1, "1 presentación de 10 unidades"],
  ] as const;
  await openInventoryApi(page, {
    profile: SALES,
    products: cases.map(([id, name, type, units], index) =>
      sizedProduct(id, name, type, units, 1000 + index),
    ),
    stock: Object.fromEntries(
      cases.map(([id, , , , onHand]) => [id, { onHand, reserved: 0 }]),
    ),
  });

  await page.goto("/inventario");
  for (const [, name, , , , text] of cases) {
    const row = page.getByRole("row").filter({
      has: page.getByRole("link", { name, exact: true }),
    });
    await expect(row.getByRole("cell").nth(3)).toHaveText(text, { useInnerText: true });
  }
  await expect(
    page.getByRole("cell", { name: "Empaque cerrado · 1 unidad", exact: true }),
  ).toBeVisible();

  for (const [id, , , , , text] of cases) {
    await page.goto(`/inventario/${id}`);
    await expect(stockValue(page, "Disponible")).toHaveText(text, { useInnerText: true });
  }
});

test("makes available the main figure of the detail", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES });

  await page.goto("/inventario/presentation-1");
  await expectStock(page, "8", "2", "6");

  const size = (term: string) =>
    stockValue(page, term).evaluate((element) =>
      Math.max(
        ...[element, ...element.querySelectorAll("*")].map((node) =>
          Number.parseFloat(getComputedStyle(node).fontSize),
        ),
      ),
    );
  const available = await size("Disponible");
  expect(available).toBeGreaterThan((await size("Existencia")) * 1.5);
  expect(available).toBeGreaterThan((await size("Reservado")) * 1.5);
});

function searchProducts() {
  return [
    presentationProduct("presentation-1", "Globo metálico", {}, 1000),
    presentationProduct("presentation-2", "Serpentina verde", {}, 1100),
    presentationProduct("presentation-3", "Serpentina archivada", { product: 1500 }, 1200),
  ];
}

async function expectFilters(page: Page, query: string, archived: boolean) {
  await expect(page.getByLabel("Buscar producto o atributo")).toHaveValue(query);
  await expect(page.getByLabel("Mostrar archivados")).toBeChecked({ checked: archived });
}

async function searchArchivedSerpentinas(page: Page) {
  await page.getByLabel("Buscar producto o atributo").fill("serpentina");
  await page.getByLabel("Mostrar archivados").check();
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Serpentina archivada" })).toBeVisible();
  await expect(page).toHaveURL(/\/inventario\?q=serpentina&archivados=true$/);
}

test("keeps the applied filters in the URL across detail, reload and history", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES, products: searchProducts() });
  await page.goto("/inventario");
  await searchArchivedSerpentinas(page);

  await page.reload();
  await expectFilters(page, "serpentina", true);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);

  const breadcrumb = page
    .getByRole("navigation", { name: /breadcrumb|ruta/i })
    .getByRole("link", { name: "Inventario" });

  await page.getByRole("link", { name: "Serpentina verde" }).click();
  await expect(page.getByRole("heading", { name: "Serpentina verde" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Serpentina verde" })).toBeVisible();
  await breadcrumb.click();
  await expect(page).toHaveURL(/\/inventario\?q=serpentina&archivados=true$/);
  await expectFilters(page, "serpentina", true);

  await page.getByRole("link", { name: "Serpentina verde" }).click();
  await expect(page.getByRole("heading", { name: "Serpentina verde" })).toBeVisible();
  await page.goBack();
  await expectFilters(page, "serpentina", true);
  await expect(page.getByRole("link", { name: "Serpentina archivada" })).toBeVisible();

  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/inventario$/);
  await expectFilters(page, "", false);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();

  await page.goBack();
  await expectFilters(page, "serpentina", true);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  await page.goForward();
  await expectFilters(page, "", false);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("keeps the filters when opening a movement from the list", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN, products: searchProducts() });
  await page.goto("/inventario?q=verde");

  await page.getByRole("link", { name: /Agregar stock a Serpentina verde/ }).click();
  await expect(page.getByRole("heading", { name: "Serpentina verde" })).toBeVisible();
  await page
    .getByRole("navigation", { name: /breadcrumb|ruta/i })
    .getByRole("link", { name: "Inventario" })
    .click();

  await expect(page).toHaveURL(/\/inventario\?q=verde$/);
});

test("ignores invalid and default values in the inventory URL", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES, products: searchProducts() });

  await page.goto("/inventario?q=&archivados=quizas");

  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page).toHaveURL(/\/inventario$/);
  await expectFilters(page, "", false);

  await page.goto("/inventario?q=5&archivados=false");
  await expect(page.getByText("No encontramos presentaciones con esos criterios.")).toBeVisible();
  await expectFilters(page, "5", false);
  const requests = await inventoryListRequests(page);
  const url = new URL(requests[requests.length - 1]?.url ?? "");
  expect(url.searchParams.get("query")).toBe("5");
  expect(url.searchParams.has("includeArchived")).toBe(false);
});

test("requests again when an unchanged search is submitted", async ({ page }) => {
  await openInventoryApi(page, { profile: SALES });
  await page.goto("/inventario?q=globo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  expect(await inventoryListRequests(page)).toHaveLength(1);

  await page.getByRole("button", { name: "Buscar" }).click();

  await expect.poll(async () => (await inventoryListRequests(page)).length).toBe(2);
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("announces loading, counts and no results in one persistent line", async ({ page }) => {
  const firstLoad = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    products: manyPresentations(21),
    inventoryListGates: [firstLoad.promise],
  });

  await page.goto("/inventario");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Cargando inventario…");
  await status.evaluate((element) => element.setAttribute("data-persisted", "true"));
  firstLoad.resolve();
  await expect(status).toHaveText("20 presentaciones cargadas");
  await expect(page.getByText("Presentaciones cargadas", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Cargar más" }).click();
  await expect(status).toHaveText("21 presentaciones");

  await page.getByLabel("Buscar producto o atributo").fill("Producto 21");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(status).toHaveText("1 presentación");

  await page.getByLabel("Buscar producto o atributo").fill("No existe");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(status).toHaveText("No encontramos presentaciones con esos criterios.");
  await expect(page.getByText("No encontramos presentaciones con esos criterios.")).toHaveCount(1);
  await expect(status).toHaveAttribute("data-persisted", "true");
});

test("keeps the search field in place in every list phase", async ({ page }) => {
  const firstLoad = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    inventoryListGates: [firstLoad.promise],
    failures: { inventoryListFailures: [null, null, 503] },
  });

  await page.goto("/inventario");
  const search = page.getByLabel("Buscar producto o atributo");
  const top = async () => (await search.boundingBox())?.y;
  await expect(page.getByRole("status")).toHaveText("Cargando inventario…");
  const loading = await top();

  firstLoad.resolve();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  expect(await top()).toBe(loading);

  await search.fill("No existe");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText("No encontramos presentaciones con esos criterios.")).toBeVisible();
  expect(await top()).toBe(loading);

  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  expect(await top()).toBe(loading);
});

test("keeps focus while loading more and moves it to the first new product", async ({ page }) => {
  const nextPage = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    products: manyPresentations(22),
    inventoryListGates: [undefined, nextPage.promise],
  });

  await page.goto("/inventario");
  const more = page.getByRole("button", { name: /Cargar más|Cargando más/ });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveText("Cargando más…");
  await expect(more).toHaveAttribute("aria-disabled", "true");
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");

  nextPage.resolve();
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeFocused();
  expect(await inventoryListRequests(page)).toHaveLength(2);
});

test("keeps focus on the retry button and then the new product after load more fails", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: manyPresentations(21),
    failures: { inventoryListFailures: [null, 503, 503] },
  });

  await page.goto("/inventario");
  await page.getByRole("button", { name: "Cargar más" }).press("Enter");
  const retry = page.getByRole("button", { name: "Reintentar" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect.poll(async () => (await inventoryListRequests(page)).length).toBe(3);
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(page.getByRole("link", { name: "Producto 21", exact: true })).toBeFocused();
});

test("keeps focus on a live element when retrying the list", async ({ page }) => {
  const retried = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    inventoryListGates: [retried.promise],
    failures: { inventoryListFailures: [503, 503] },
  });

  await page.goto("/inventario");
  const retry = page.getByRole("button", { name: "Reintentar" });
  await retry.press("Enter");
  await expect.poll(async () => (await inventoryListRequests(page)).length).toBe(2);
  await expect(retry).toBeFocused();
  await retry.press("Enter");

  await expect(page.getByRole("status")).toBeFocused();
  retried.resolve();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("status")).toBeFocused();
});

test("searches and labels inventory presentations with custom attribute values", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Torta dulce", {}, 1000, [
        { name: "Sabor", value: "Chocolate" },
        { name: "Cobertura", value: "Belga" },
      ]),
      presentationProduct("presentation-2", "Ramo primaveral", {}, 1100, [
        { name: "Flor", value: "Tulipán" },
        { name: "Color", value: "Amarillo" },
      ]),
      presentationProduct("presentation-3", "Caja sin atributos", {}, 1200, []),
    ],
  });

  await page.goto("/inventario");
  await expect(page.getByRole("link", { name: "Torta dulce" })).toBeVisible();
  await expect(page.getByText("Sabor: Chocolate · Cobertura: Belga")).toBeVisible();
  await expect(page.getByText("Flor: Tulipán · Color: Amarillo")).toBeVisible();
  await expect(page.getByText("Variante sin atributos")).toBeVisible();

  const search = page.getByLabel("Buscar producto o atributo");
  await search.fill("chocolate");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Torta dulce" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ramo primaveral" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/inventario\?q=chocolate$/);

  await search.fill("tulipan");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Ramo primaveral" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Torta dulce" })).toHaveCount(0);

  await search.fill("amarillo tulipan");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Ramo primaveral" })).toBeVisible();

  await search.fill("chocolate tulipan");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(
    page.getByText("No encontramos presentaciones con esos criterios."),
  ).toBeVisible();
});
