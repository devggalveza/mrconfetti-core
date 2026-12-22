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

async function openProductEditor(page: Page) {
  await page.getByRole("button", { name: "Editar producto" }).click();
  return page.getByRole("form", { name: "Editar producto" });
}

function seedVariantCard(page: Page) {
  return page.locator("article", { hasText: "Talla: #5" });
}

async function openVariantEditor(page: Page) {
  const card = seedVariantCard(page);
  await card.getByRole("button", { name: "Editar variante" }).click();
  return card.getByRole("form", { name: "Editar variante" });
}

function seedPresentationItem(page: Page) {
  return page.locator("li", { hasText: "Empaque cerrado" });
}

async function openPresentationEditor(page: Page) {
  const item = seedPresentationItem(page);
  await item.getByRole("button", { name: "Editar presentación" }).click();
  return item.getByRole("form", { name: "Editar presentación" });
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

test("edits product name, variant attributes and presentation packaging with absolute PATCH bodies", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();

  const productForm = await openProductEditor(page);
  await productForm.getByLabel("Nombre del producto").fill("Globo premium");
  await productForm.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(page.getByRole("heading", { name: "Globo premium" })).toBeVisible();
  expect(api.products[0]?.name).toBe("Globo premium");

  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Talla").fill("");
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page.locator("article", { hasText: "Color: Azul" })).toBeVisible();
  expect(api.products[0]?.variants[0]).toMatchObject({
    size: null,
    color: "Azul",
    design: "Liso",
    material: "Látex",
  });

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
    body: { size: null, color: "Azul", design: "Liso", material: "Látex" },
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
  await form.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(form.getByText("Ingresá un nombre para el producto.")).toBeVisible();

  await form.getByLabel("Nombre del producto").fill("Globo nuevo");
  await form.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No pudimos guardar el nombre del producto. Intentá nuevamente." }),
  ).toBeVisible();
  await expect(page.getByText(/No pudimos confirmar si se guardó/)).toHaveCount(0);

  await form.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar nombre" }).click();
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
  await form.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "No tenés permiso para editar productos." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(
    form.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await form.getByRole("button", { name: "Guardar nombre" }).click();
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
  await form.getByRole("button", { name: "Guardar nombre" }).click();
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
  await form.getByRole("button", { name: "Guardar nombre" }).click();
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
  await expect(page.locator("article", { hasText: "Color: Azul" })).toBeVisible();
  const bodies = (await api.fetchLog())
    .filter((entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/variants/variant-1"))
    .map((entry) => entry.body);
  expect(new Set(bodies).size).toBe(1);
  expect(bodies[0]).toBe(
    JSON.stringify({ size: "#5", color: "Azul", design: "Liso", material: "Látex" }),
  );
});

test("keeps duplicate variant and presentation conflicts on their specific copy", async ({ page }) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    products: [
      {
        id: "product-1",
        name: "Globo metálico",
        archivedAt: null,
        createdAt: 1000,
        updatedAt: 1000,
        variants: [
          {
            id: "variant-1",
            productId: "product-1",
            size: "#5",
            color: "Rojo",
            design: "Liso",
            material: "Látex",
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
            size: "#7",
            color: "Azul",
            design: "Liso",
            material: "Látex",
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
  await productForm.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(page.getByRole("button", { name: "Editar producto" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  productGate.resolve();
  await expect(page.getByRole("heading", { name: "Globo premium" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar producto" })).toBeEnabled();

  const variantForm = await openVariantEditor(page);
  await variantForm.getByLabel("Color").fill("Azul");
  await variantForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeDisabled();
  variantGate.resolve();
  await expect(page.locator("article", { hasText: "Color: Azul" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeEnabled();

  const presentationForm = await openPresentationEditor(page);
  await presentationForm.getByLabel("Unidades por presentación").fill("50");
  await presentationForm.getByRole("button", { name: "Guardar presentación" }).click();
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar variante" })).toBeDisabled();
  presentationGate.resolve();
  await expect(page.getByText("Empaque cerrado · 50 unidades")).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar presentación" })).toBeEnabled();
});

test("views detail read-only for sales without sending or showing costs", async ({ page }) => {
  await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo/product-1");

  await expect(page.getByRole("heading", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar producto" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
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
