import { expect, test, type Page } from "@playwright/test";
import { openCatalogApi, type MockProfile } from "./helpers/catalog-mock";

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

async function patchBodies(page: Page): Promise<unknown[]> {
  const log = await page.evaluate(() => window.__catalogFetchLog ?? []);
  return log
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/presentations/"))
    .map((entry) => (entry.body ? JSON.parse(entry.body) : null));
}

test("shows catalog navigation only for capabilities and keeps profile and sign-out reachable", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/");

  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");
  await expect(nav.getByRole("link", { name: "Inventario" })).toHaveAttribute("href", "/inventario");
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clientes");
  await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveAttribute("href", "/perfil");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
});

test("hides catalog navigation for fulfillment and shows a clear denial on direct catalog access", async ({ page }) => {
  await openCatalogApi(page, { profile: FULFILLMENT });

  await page.goto("/");
  const nav = page.getByRole("navigation");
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
  await expect(page.getByRole("heading", { name: "Nuevo producto" })).toBeVisible();
  await page.getByLabel("Nombre del producto").fill("Inflador");
  await page.getByRole("button", { name: "Crear producto" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { name: "Inflador" })).toBeVisible();
  const log = await api.fetchLog();
  const post = log.find((entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"));
  expect(post?.credentials).toBe("include");
  expect(post?.body).toBe(JSON.stringify({ name: "Inflador" }));
});

test("shows contract validation errors next to the product name field", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN, rejectProductName: "Rechazado" });

  await page.goto("/catalogo/nuevo");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Ingresá un nombre para el producto.")).toBeVisible();
  await expect(page.getByLabel("Nombre del producto")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Nombre del producto").fill("Rechazado");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
});

test("manages variants, presentations and prices with duplicate and validation feedback", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();

  await page.getByLabel("Color").fill("Rojo");
  await page.getByLabel("Talla").fill("#5");
  await page.getByLabel("Diseño").fill("Liso");
  await page.getByLabel("Material").fill("Látex");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();

  await page.getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(page.getByText("Azul")).toBeVisible();

  const variantSections = page.locator("article", { hasText: "Azul" });
  await variantSections.getByLabel("Unidades por presentación").fill("0");
  await variantSections.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(variantSections.getByText("Ingresá una cantidad de unidades mayor a 0.")).toBeVisible();

  await variantSections.getByLabel("Tipo de presentación").selectOption("loose_units");
  await variantSections.getByLabel("Unidades por presentación").fill("1");
  await variantSections.getByRole("button", { name: "Agregar presentación" }).click();
  const newPresentation = page.locator("li", { hasText: "Unidades sueltas" });
  await expect(newPresentation).toBeVisible();
  await newPresentation.getByRole("button", { name: "Editar precios" }).click();
  await newPresentation.getByLabel("Precio de venta (Q)").fill("7.50");
  await newPresentation.getByLabel("Costo (Q)").fill("4.25");
  await newPresentation.getByRole("button", { name: "Guardar precios" }).click();
  await expect(page.getByText("Precio de venta: Q 7.50")).toBeVisible();
  await expect(page.getByText("Costo: Q 4.25")).toBeVisible();
  expect(await patchBodies(page)).toContainEqual({
    sellingPriceCentavos: 750,
    costCentavos: 425,
  });
  expect(api.products[0]?.variants).toHaveLength(2);
});

test("views detail read-only for sales without sending or showing costs", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo/product-1");

  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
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

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill("Sin permiso");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No tenés permiso para crear productos." })).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
});

test("shows neutral retryable copy when product creation conflicts", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { createFailures: [409] },
  });

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill("Producto concurrente");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);

  await page.getByRole("button", { name: "Crear producto" }).click();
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

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill("Sesión vencida");
  await page.getByRole("button", { name: "Crear producto" }).click();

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
  await page.getByLabel("Color").fill("Verde");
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
  const greenVariant = page.locator("article", { hasText: "Verde" });
  await expect(greenVariant).toBeVisible();

  await greenVariant.getByRole("button", { name: "Agregar presentación" }).click();
  const presentationAlert = greenVariant
    .getByRole("alert")
    .filter({ hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar." });
  await expect(presentationAlert).toBeVisible();
  await expect(
    presentationAlert.getByRole("link", { name: "Revisar el catálogo" }),
  ).toHaveAttribute("href", "/catalogo");
  await expect(
    greenVariant.getByText("No pudimos guardar la presentación. Intentá nuevamente."),
  ).toHaveCount(0);
  await greenVariant.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(greenVariant.getByText("Empaque cerrado · 1 unidades")).toBeVisible();
});

test("warns that a stalled product create has an uncertain result instead of a safe retry", async ({ page }) => {
  test.setTimeout(20_000);
  await openCatalogApi(page, { profile: ADMIN, stallCreate: true });

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre del producto").fill("Inflador");
  await page.getByRole("button", { name: "Crear producto" }).click();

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
  await page.getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expect(page.locator("article", { hasText: "Azul" })).toHaveCount(0);

  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.locator("article", { hasText: "Azul" })).toBeVisible();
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

  await page.getByLabel("Color").fill("Azul");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await page.getByLabel("Color").fill("Verde");
  await page.getByRole("button", { name: "Agregar variante" }).click();

  secondRefresh.resolve();
  await expect(page.locator("article", { hasText: "Verde" })).toBeVisible();

  const staleResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/catalog/products/product-1") &&
      response.request().method() === "GET",
  );
  firstRefresh.resolve();
  await staleResponse;

  await expect(page.locator("article", { hasText: "Verde" })).toBeVisible();
  await expect(page.locator("article", { hasText: "Azul" })).toBeVisible();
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
    await page.getByLabel("Color").fill("Azul");
    await page.getByRole("button", { name: "Agregar variante" }).click();

    await expect(page.getByText(scenario.message)).toBeVisible();
    await expect(page.locator("article", { hasText: "Azul" })).toHaveCount(0);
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
  await page.getByLabel("Color").fill("Azul");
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
