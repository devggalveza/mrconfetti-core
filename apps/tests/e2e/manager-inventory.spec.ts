import { expect, test, type Page } from "@playwright/test";
import { openInventoryApi, type MockProfile } from "./helpers/inventory-mock";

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

function presentationProduct(
  presentationId: string,
  name: string,
  archived: { product?: number; variant?: number; presentation?: number } = {},
) {
  const productId = `product-${presentationId}`;
  const variantId = `variant-${presentationId}`;
  return {
    id: productId,
    name,
    archivedAt: archived.product ?? null,
    createdAt: 1000,
    updatedAt: 1000,
    variants: [
      {
        id: variantId,
        productId,
        size: null,
        color: null,
        design: null,
        material: null,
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
            createdAt: 1200,
            updatedAt: 1200,
          },
        ],
      },
    ],
  };
}

async function movementRequests(page: Page) {
  const log = await page.evaluate(() => window.__inventoryFetchLog ?? []);
  return log.filter(
    (entry) => entry.method === "POST" && entry.url.includes("/movements"),
  );
}

test("shows inventory navigation only for stock capabilities", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });
  await page.goto("/");

  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("lists presentations with API-derived stock for sales without actions or cost", async ({ page }) => {
  const api = await openInventoryApi(page, { profile: SALES });

  await page.goto("/inventario");

  await expect(page.getByRole("heading", { name: "Inventario" })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Inventario" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveAttribute(
    "href",
    "/inventario/presentation-1",
  );
  await expect(page.getByText(/Existencia: 8/)).toBeVisible();
  await expect(page.getByText(/Reservado: 2/)).toBeVisible();
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Registrar movimiento" })).toHaveCount(0);
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  const log = await api.fetchLog();
  expect(log).toContainEqual(
    expect.objectContaining({
      url: expect.stringContaining("/api/inventory/presentations/presentation-1/stock"),
      method: "GET",
      credentials: "include",
    }),
  );
});

test("shows cost and manage actions only for administration with costs:read", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario");

  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(page.getByRole("link", { name: "Registrar movimiento" })).toHaveAttribute(
    "href",
    "/inventario/presentation-1",
  );
});

test("hides cost and keeps stock information without costs:read", async ({ page }) => {
  await openInventoryApi(page, {
    profile: {
      roles: ["administration"],
      capabilities: ["catalog:read", "stock:read", "stock:manage"],
    },
  });

  await page.goto("/inventario");
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Registrar movimiento" })).toBeVisible();
});

test("denies direct inventory access for fulfillment and hides its navigation entry", async ({ page }) => {
  await openInventoryApi(page, { profile: FULFILLMENT });

  await page.goto("/");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Inventario" })).toHaveCount(0);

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
    failures: { catalogFailures: [503] },
  });

  await page.goto("/inventario");

  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar el inventario. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("marks failed and missing stock rows while rendering the other rows", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Globo metálico"),
      presentationProduct("presentation-2", "Serpentina"),
      presentationProduct("presentation-3", "Confeti"),
    ],
    stock: {
      "presentation-1": { onHand: 8, reserved: 2 },
      "presentation-2": { onHand: 5, reserved: 1 },
      "presentation-3": { onHand: 3, reserved: 0 },
    },
    stockFailuresByPresentation: {
      "presentation-2": [503],
      "presentation-3": [404],
    },
  });

  await page.goto("/inventario");

  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();
  const failedRow = page.locator("li", { hasText: "Serpentina" });
  await expect(
    failedRow.getByText("No pudimos consultar el stock de esta presentación."),
  ).toBeVisible();
  await expect(failedRow.getByRole("button", { name: "Reintentar" })).toBeVisible();
  const removedRow = page.locator("li", { hasText: "Confeti" });
  await expect(removedRow.getByText("Esta presentación ya no existe.")).toBeVisible();
  await expect(removedRow.getByRole("button", { name: "Reintentar" })).toBeVisible();
});

test("retries only the failed stock row", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Globo metálico"),
      presentationProduct("presentation-2", "Serpentina"),
    ],
    stock: {
      "presentation-1": { onHand: 8, reserved: 2 },
      "presentation-2": { onHand: 5, reserved: 1 },
    },
    stockFailuresByPresentation: { "presentation-2": [503] },
  });

  await page.goto("/inventario");
  const failedRow = page.locator("li", { hasText: "Serpentina" });
  await expect(failedRow.getByRole("button", { name: "Reintentar" })).toBeVisible();
  const stockRequests = async () =>
    (await api.fetchLog()).filter(
      (entry) => entry.method === "GET" && entry.url.includes("/stock"),
    );
  const before = await stockRequests();
  const firstRowBefore = before.filter((entry) => entry.url.includes("presentation-1")).length;

  await failedRow.getByRole("button", { name: "Reintentar" }).click();

  await expect(failedRow.getByText(/Existencia: 5 · Reservado: 1 · Disponible: 4/)).toBeVisible();
  const after = await stockRequests();
  expect(after.filter((entry) => entry.url.includes("presentation-1")).length).toBe(
    firstRowBefore,
  );
  expect(after.filter((entry) => entry.url.includes("presentation-2")).length).toBeGreaterThan(
    before.filter((entry) => entry.url.includes("presentation-2")).length,
  );
});

test("bounds concurrent stock requests while loading the overview", async ({ page }) => {
  const gates = Array.from({ length: 6 }, () => deferred());
  const products = Array.from({ length: 6 }, (_, index) =>
    presentationProduct(`presentation-${index + 1}`, `Producto ${index + 1}`),
  );
  const stock = Object.fromEntries(
    products.map((product, index) => [
      product.variants[0]?.presentations[0]?.id ?? "",
      { onHand: index + 1, reserved: 0 },
    ]),
  );
  const api = await openInventoryApi(page, {
    profile: SALES,
    products,
    stock,
    stockGates: gates.map((gate) => gate.promise),
  });

  const navigation = page.goto("/inventario");
  await expect.poll(() => api.inFlightStock(), { timeout: 5_000 }).toBe(4);
  expect(api.maxInFlightStock()).toBeLessThanOrEqual(4);
  for (const gate of gates) {
    gate.resolve();
  }
  await navigation;
  await expect(page.getByRole("link", { name: "Producto 6" })).toBeVisible();
  await expect.poll(() => api.inFlightStock(), { timeout: 5_000 }).toBe(0);
  await expect(page.getByText(/Existencia: 6 · Reservado: 0 · Disponible: 6/)).toBeVisible();
  expect(api.maxInFlightStock()).toBe(4);
});

test("renders settled stock rows while other rows are still loading", async ({ page }) => {
  const pendingStock = deferred();
  await openInventoryApi(page, {
    profile: SALES,
    products: [
      presentationProduct("presentation-1", "Globo metálico"),
      presentationProduct("presentation-2", "Serpentina"),
    ],
    stock: {
      "presentation-1": { onHand: 8, reserved: 2 },
      "presentation-2": { onHand: 5, reserved: 1 },
    },
    stockGatesByPresentation: { "presentation-2": [pendingStock.promise] },
  });

  await page.goto("/inventario");

  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();
  const loadingRow = page.locator("li", { hasText: "Serpentina" });
  await expect(loadingRow.getByRole("status")).toContainText("Cargando stock…");
  await expect(loadingRow.getByText(/Existencia: 5/)).toHaveCount(0);

  pendingStock.resolve();
  await expect(loadingRow.getByText(/Existencia: 5 · Reservado: 1 · Disponible: 4/)).toBeVisible();
  await expect(loadingRow.getByRole("status")).toHaveCount(0);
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

test("shows the empty inventory state when there are no presentations", async ({ page }) => {
  await openInventoryApi(page, { profile: ADMIN, products: [] });

  await page.goto("/inventario");

  await expect(page.getByText("Todavía no hay presentaciones para consultar stock.")).toBeVisible();
});

test("redirects to login when an inventory list session expires", async ({ page }) => {
  await openInventoryApi(page, {
    profile: SALES,
    failures: { stockFailures: [401] },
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
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();
});

test("shows stock before slow catalog metadata enriches the detail", async ({ page }) => {
  const catalogGate = deferred();
  await openInventoryApi(page, {
    profile: ADMIN,
    catalogGates: [catalogGate.promise],
  });

  await page.goto("/inventario/presentation-1");

  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Stock de la presentación" })).toBeVisible();
  await expect(page.getByText("Presentación presentation-1")).toBeVisible();
  await expect(page.getByText("Costo: Q 3.00")).toHaveCount(0);

  catalogGate.resolve();
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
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
  await expect(page.getByText(/Disponible: 6/)).toHaveCount(0);
});

test("records a receipt movement and updates the displayed stock", async ({ page }) => {
  const api = await openInventoryApi(page, { profile: ADMIN });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();

  await page.getByLabel("Cantidad").fill("5");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  await expect(page.getByText("Movimiento registrado.")).toBeVisible();
  await expect(page.getByText(/Existencia: 13 · Reservado: 2 · Disponible: 11/)).toBeVisible();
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
  await expect(page.getByText(/Existencia: 6 · Reservado: 2 · Disponible: 4/)).toBeVisible();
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
  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();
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
  await expect(page.getByText(/Existencia: 12 · Reservado: 2 · Disponible: 10/)).toBeVisible();
  const requests = await movementRequests(page);
  expect(requests).toHaveLength(2);
  expect(requests[0]?.headers["idempotency-key"]).toBe(requests[1]?.headers["idempotency-key"]);
  expect(requests[0]?.body).toBe(requests[1]?.body);
  expect(api.movements).toHaveLength(1);

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText(/Existencia: 13 · Reservado: 2 · Disponible: 11/)).toBeVisible();
  const afterNewIntent = await movementRequests(page);
  expect(afterNewIntent).toHaveLength(3);
  expect(afterNewIntent[2]?.headers["idempotency-key"]).not.toBe(
    afterNewIntent[0]?.headers["idempotency-key"],
  );
  expect(api.movements).toHaveLength(2);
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
  await expect(page.getByText(/Existencia: 12 · Reservado: 2 · Disponible: 10/)).toBeVisible();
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
  await expect(page.getByText(/Existencia: 12 · Reservado: 2 · Disponible: 10/)).toBeVisible();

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
  await expect(page.getByText(/Existencia: 12 · Reservado: 2 · Disponible: 10/)).toBeVisible();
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
  await expect(page.getByText(/Existencia: 11 · Reservado: 2 · Disponible: 9/)).toBeVisible();
  await page.getByRole("button", { name: "Descartar y empezar de nuevo" }).click();
  await page.getByRole("button", { name: "Confirmar descarte" }).click();

  await expect(page.getByText("Movimiento registrado.")).toHaveCount(0);
  expect(api.movements).toHaveLength(1);
  expect(api.movements[0]?.quantity).toBe(3);
  expect(await movementRequests(page)).toHaveLength(1);
  await expect(page.getByText(/Existencia: 11 · Reservado: 2 · Disponible: 9/)).toBeVisible();
});

test("shows a saved notice with retry when the post-movement stock refresh fails", async ({ page }) => {
  await openInventoryApi(page, {
    profile: ADMIN,
    failures: { stockFailures: [null, 503] },
  });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();
  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expect(page.getByText(/Existencia: 8 · Reservado: 2 · Disponible: 6/)).toBeVisible();

  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/Existencia: 10 · Reservado: 2 · Disponible: 8/)).toBeVisible();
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
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();

  await page.getByLabel("Cantidad").fill("1");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();

  await page.getByLabel("Cantidad").fill("2");
  await page.getByRole("button", { name: "Registrar movimiento" }).click();
  await expect(page.getByText("Movimiento registrado.")).toBeVisible();

  secondRefresh.resolve();
  await expect(page.getByText(/Existencia: 11 · Reservado: 2 · Disponible: 9/)).toBeVisible();

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/inventory/presentations/presentation-1/stock") &&
      response.request().method() === "GET",
  );
  firstRefresh.resolve();
  await staleResponse;

  await expect(page.getByText(/Existencia: 11 · Reservado: 2 · Disponible: 9/)).toBeVisible();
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
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
});

test("hides archived records from the inventory overview using the default listing", async ({ page }) => {
  const api = await openInventoryApi(page, {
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
  const log = await api.fetchLog();
  const catalogRequest = log.find(
    (entry) => entry.method === "GET" && new URL(entry.url).pathname === "/api/catalog/products",
  );
  expect(catalogRequest).toBeDefined();
  expect(new URL(catalogRequest?.url ?? "").searchParams.has("includeArchived")).toBe(false);
  const stockRequests = log.filter(
    (entry) => entry.method === "GET" && entry.url.includes("/stock"),
  );
  expect(stockRequests).toHaveLength(1);
  expect(stockRequests[0]?.url).toContain("presentation-1");
});

test("shows archived movement conflict copy without offering a retry", async ({ page }) => {
  const api = await openInventoryApi(page, {
    profile: ADMIN,
    products: [presentationProduct("presentation-1", "Globo metálico", { presentation: 1500 })],
  });

  await page.goto("/inventario/presentation-1");
  await expect(page.getByText(/Disponible: 6/)).toBeVisible();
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
