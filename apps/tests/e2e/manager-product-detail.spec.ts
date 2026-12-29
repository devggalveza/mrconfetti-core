import { expect, test } from "@playwright/test";
import { imageFile } from "./helpers/catalog-create-helpers";
import { openDetailTab, detailArticle } from "./helpers/catalog-detail";
import { createSeedCatalog, openCatalogApi, type MockProfile } from "./helpers/catalog-mock";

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

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("shows a fresh product without leaking the previous one while it loads", async ({ page }) => {
  const products = createSeedCatalog();
  products.push({
    id: "product-2",
    name: "Serpentina verde",
    variantAttributes: [],
    archivedAt: null,
    createdAt: 2000,
    updatedAt: 2000,
    variants: [],
  });
  const productGate = deferred();
  await openCatalogApi(page, {
    profile: ADMIN,
    products,
    productGetGates: [undefined, productGate.promise],
  });

  await page.goto("/catalogo");
  await page.getByRole("link", { name: "Globo metálico" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();

  await page
    .getByRole("navigation", { name: "Ruta de navegación" })
    .getByRole("link", { name: "Catálogo" })
    .click();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();

  await page.getByRole("link", { name: "Serpentina verde" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cargando producto…" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Producto" })).toBeVisible();
  await expect(page.getByText("Globo metálico")).toHaveCount(0);
  await expect(page.getByText("Serpentina verde")).toHaveCount(0);

  productGate.resolve();
  await expect(page.getByRole("heading", { level: 1, name: "Serpentina verde" })).toBeVisible();
});

test("opens a saved product with full-width tabs, a centered general form and real name editing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/product-1");

  const heading = page.getByRole("heading", { level: 1, name: "Globo metálico" });
  await expect(heading).toBeVisible();
  const tablist = page.getByRole("tablist", { name: "Secciones del producto" });
  await expect(tablist).toBeVisible();
  const tabs = tablist.getByRole("tab");
  await expect(tabs).toHaveText(["General", "Variantes", "Imágenes", "Presentaciones"]);
  await expect(tablist.getByRole("tab", { name: "General" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  const header = page.getByRole("banner");
  const headerBox = (await header.boundingBox())!;
  const tablistBox = (await tablist.boundingBox())!;
  expect(tablistBox.x).toBeCloseTo(headerBox.x, 0);
  expect(tablistBox.width).toBeCloseTo(headerBox.width, 0);
  expect(Math.abs(tablistBox.y - (headerBox.y + headerBox.height))).toBeLessThan(2);
  await expect(tablist).toHaveCSS("border-bottom-width", "1px");

  const container = (await page.locator('[data-slot="page-container"]').boundingBox())!;
  const general = page.locator('[data-slot="product-general"]');
  const generalBox = (await general.boundingBox())!;
  await expect(general).toHaveCSS("max-width", "810px");
  expect(generalBox.width).toBeCloseTo(810, 0);
  expect(generalBox.x + generalBox.width / 2).toBeCloseTo(container.x + container.width / 2, 0);

  const form = page.getByRole("form", { name: "Datos del producto" });
  const name = form.getByLabel("Nombre del producto");
  await expect(name).toHaveValue("Globo metálico");
  const status = form.getByLabel("Estado");
  await expect(status).toHaveValue("active");
  await expect(status.locator("option")).toHaveText(["Activo", "Archivado"]);

  const back = form.getByRole("button", { name: "Atrás", exact: true });
  const update = form.getByRole("button", { name: "Actualizar", exact: true });
  await expect(back).toBeVisible();
  const left = (await back.boundingBox())!;
  const right = (await update.boundingBox())!;
  expect(right.x - left.x - left.width).toBeCloseTo(8, 0);
  expect(right.y).toBeCloseTo(left.y, 0);
  await name.fill("Globo premium");
  await form.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await page.goto("/catalogo/product-1");
  await expect(name).toHaveValue("Globo metálico");

  await name.fill("Globo premium");
  await form.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Globo premium" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
  expect(api.products[0]?.name).toBe("Globo premium");
  const patches = (await api.fetchLog())
    .filter((entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/products/product-1"))
    .map((entry) => entry.body);
  expect(patches).toEqual([JSON.stringify({ name: "Globo premium" })]);
});

test("requires saving a dirty name before changing status and confirms archive and unarchive", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");

  const form = page.getByRole("form", { name: "Datos del producto" });
  const name = form.getByLabel("Nombre del producto");
  const status = form.getByLabel("Estado");

  await name.fill("Globo sin guardar");
  await status.selectOption("archived");
  await expect(
    form.getByText("Guardá el nombre del producto antes de cambiar el estado."),
  ).toBeVisible();
  await expect(status).toHaveValue("active");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(api.products[0]?.archivedAt ?? null).toBeNull();

  await form.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await page.goto("/catalogo/product-1");
  await expect(name).toHaveValue("Globo metálico");

  await status.selectOption("archived");
  const confirmArchive = page.getByRole("alertdialog");
  await expect(confirmArchive).toContainText("¿Archivar este producto?");
  await confirmArchive.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(status).toHaveValue("active");
  expect(api.products[0]?.archivedAt ?? null).toBeNull();

  await status.selectOption("archived");
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(page.getByText("Este producto está archivado y es de solo lectura.")).toBeVisible();
  await expect(status).toHaveValue("archived");
  await expect(name).toBeDisabled();
  await expect(form.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  expect(api.products[0]?.archivedAt).not.toBeNull();

  await status.selectOption("active");
  await expect(page.getByRole("alertdialog")).toContainText("¿Desarchivar este producto?");
  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page.getByText("Este producto está archivado y es de solo lectura.")).toHaveCount(0);
  await expect(status).toHaveValue("active");
  await expect(name).toBeEnabled();
  expect(api.products[0]?.archivedAt ?? null).toBeNull();

  const log = await api.fetchLog();
  expect(
    log.filter((entry) => entry.method === "POST" && entry.url.endsWith("/products/product-1/archive")),
  ).toHaveLength(1);
  expect(
    log.filter(
      (entry) => entry.method === "POST" && entry.url.endsWith("/products/product-1/unarchive"),
    ),
  ).toHaveLength(1);
  expect(log.filter((entry) => entry.method === "PATCH")).toHaveLength(0);
});

test("keeps temporary product images across tab switches without mutating the catalog", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const revoked: string[] = [];
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
      original(url);
    };
    (window as unknown as { __revokedDetailImageUrls?: string[] }).__revokedDetailImageUrls =
      revoked;
  });
  const api = await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Imágenes");

  const panel = page.getByRole("tabpanel", { name: "Imágenes" });
  await expect(panel.getByText("Vista previa temporal: las imágenes no se guardan.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await panel.locator('input[type="file"]').setInputFiles([
    imageFile("globo.png", "image/png"),
    imageFile("confeti.webp", "image/webp"),
  ]);
  await expect(panel.getByRole("img", { name: "Vista previa de globo.png" })).toBeVisible();
  await expect(panel.getByRole("img", { name: "Vista previa de confeti.webp" })).toBeVisible();
  await expect(panel.getByText("Principal")).toBeVisible();

  await openDetailTab(page, "Variantes");
  await openDetailTab(page, "Presentaciones");
  await openDetailTab(page, "General");
  await openDetailTab(page, "Imágenes");
  await expect(
    page.getByRole("tabpanel", { name: "Imágenes" }).getByRole("img", { name: "Vista previa de globo.png" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tabpanel", { name: "Imágenes" }).getByRole("img", { name: "Vista previa de confeti.webp" }),
  ).toBeVisible();

  const panelAgain = page.getByRole("tabpanel", { name: "Imágenes" });
  await panelAgain.getByRole("button", { name: "Quitar imagen globo.png" }).click();
  await expect(panelAgain.getByRole("img", { name: "Vista previa de globo.png" })).toHaveCount(0);
  const remainingSource = await panelAgain
    .getByRole("img", { name: "Vista previa de confeti.webp" })
    .getAttribute("src");
  expect(remainingSource).toMatch(/^blob:/);

  const log = await api.fetchLog();
  expect(log.filter((entry) => entry.method !== "GET")).toHaveLength(0);

  await page
    .getByRole("navigation", { name: "Navegación principal" })
    .getByRole("link", { name: "Catálogo" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as unknown as { __revokedDetailImageUrls?: string[] })
            .__revokedDetailImageUrls ?? [],
      ),
    )
    .toContain(remainingSource);
});

test("keeps attributes and variants on the variants tab and presentations with prices on their tab", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");

  await openDetailTab(page, "Variantes");
  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await expect(attributes).toBeVisible();
  await expect(attributes.getByRole("button", { name: "Agregar atributo" })).toBeVisible();
  const variants = page.getByRole("tabpanel", { name: "Variantes" });
  const variantArticle = detailArticle(page, "Talla: #5");
  await expect(variantArticle).toBeVisible();
  await expect(variantArticle.getByRole("button", { name: "Editar variante" })).toBeVisible();
  await expect(variantArticle.getByRole("button", { name: "Archivar variante" })).toBeVisible();
  await expect(variants.getByText("Empaque cerrado · 100 unidades")).toHaveCount(0);

  await openDetailTab(page, "Presentaciones");
  await expect(page.getByRole("region", { name: "Atributos de variante" })).toHaveCount(0);
  const presentations = page.getByRole("tabpanel", { name: "Presentaciones" });
  const presentationArticle = detailArticle(page, "Talla: #5");
  await expect(presentationArticle).toBeVisible();
  await expect(presentationArticle.getByText("Empaque cerrado · 100 unidades")).toBeVisible();
  await expect(presentationArticle.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(presentationArticle.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(presentationArticle.getByRole("button", { name: "Editar precios" })).toBeVisible();
  await expect(presentationArticle.getByRole("button", { name: "Editar presentación" })).toBeVisible();
  await expect(
    presentationArticle.getByRole("button", { name: "Archivar presentación" }),
  ).toBeVisible();
  await expect(presentations.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
});

test("supports keyboard tab navigation and keeps the tabs responsive on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");

  const tablist = page.getByRole("tablist", { name: "Secciones del producto" });
  await expect(tablist).toBeVisible();
  const tablistBox = (await tablist.boundingBox())!;
  expect(tablistBox.x).toBeGreaterThanOrEqual(0);
  expect(tablistBox.x + tablistBox.width).toBeLessThanOrEqual(390);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  const nameBox = (await page.getByLabel("Nombre del producto").boundingBox())!;
  const statusBox = (await page.getByLabel("Estado").boundingBox())!;
  expect(statusBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);

  const general = page.getByRole("tab", { name: "General" });
  await general.focus();
  await page.keyboard.press("ArrowRight");
  const variantsTab = page.getByRole("tab", { name: "Variantes" });
  await expect(variantsTab).toBeFocused();
  await expect(variantsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Variantes" })).toBeVisible();

  await page.keyboard.press("End");
  const presentationsTab = page.getByRole("tab", { name: "Presentaciones" });
  await expect(presentationsTab).toBeFocused();
  await expect(presentationsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Presentaciones" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test("keeps read-only access disabled on every detail tab without mutations", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: SALES });
  await page.goto("/catalogo/product-1");

  const form = page.getByRole("form", { name: "Datos del producto" });
  await expect(form.getByLabel("Nombre del producto")).toBeDisabled();
  await expect(form.getByLabel("Estado")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);

  await openDetailTab(page, "Variantes");
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar atributo" })).toHaveCount(0);

  await openDetailTab(page, "Presentaciones");
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);

  expect((await api.fetchLog()).filter((entry) => entry.method !== "GET")).toHaveLength(0);
});

test("links catalog presentations to add stock for stock:manage", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/product-1");

  await openDetailTab(page, "Presentaciones");
  const article = detailArticle(page, "Talla: #5");
  await expect(
    article.getByRole("link", { name: /Agregar stock a Empaque cerrado/ }),
  ).toHaveAttribute("href", "/inventario/presentation-1#movimiento");
  await expect(article.getByRole("link", { name: /Ver stock/ })).toHaveCount(0);
});

test("links catalog presentations to stock read for stock:read without stock:manage", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: SALES });
  await page.goto("/catalogo/product-1");

  await openDetailTab(page, "Presentaciones");
  const article = detailArticle(page, "Talla: #5");
  await expect(
    article.getByRole("link", { name: /Ver stock de Empaque cerrado/ }),
  ).toHaveAttribute("href", "/inventario/presentation-1");
  await expect(article.getByRole("link", { name: /Agregar stock/ })).toHaveCount(0);
});

test("offers stock read instead of add stock for effectively archived catalog presentations", async ({
  page,
}) => {
  const products = createSeedCatalog().map((product) => ({
    ...product,
    archivedAt: 1500,
  }));
  await openCatalogApi(page, { profile: ADMIN, products });
  await page.goto("/catalogo/product-1");

  await openDetailTab(page, "Presentaciones");
  const article = detailArticle(page, "Talla: #5");
  await expect(
    article.getByRole("link", { name: /Ver stock de Empaque cerrado/ }),
  ).toHaveAttribute("href", "/inventario/presentation-1");
  await expect(article.getByRole("link", { name: /Agregar stock/ })).toHaveCount(0);
});

test("omits stock links from catalog presentations without stock:read", async ({ page }) => {
  await openCatalogApi(page, {
    profile: { roles: ["sales"], capabilities: ["catalog:read"] },
  });
  await page.goto("/catalogo/product-1");

  await openDetailTab(page, "Presentaciones");
  const article = detailArticle(page, "Talla: #5");
  await expect(article.getByRole("link", { name: /Agregar stock|Ver stock/ })).toHaveCount(0);
});

for (const width of [390, 320]) {
  test(`keeps presentation row actions within the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openCatalogApi(page, { profile: ADMIN });
    await page.goto("/catalogo/product-1");
    await openDetailTab(page, "Presentaciones");

    const article = detailArticle(page, "Talla: #5");
    const row = article.getByRole("listitem");
    await expect(row).toBeVisible();
    await expect(
      row.getByRole("link", { name: /Agregar stock a Empaque cerrado/ }),
    ).toBeVisible();
    await expect(row.getByRole("button", { name: "Editar precios" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Editar presentación" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Archivar presentación" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const articleBox = await article.boundingBox();
    expect(articleBox).not.toBeNull();
    const controls = row.locator("a, button");
    const count = await controls.count();
    expect(count).toBeGreaterThanOrEqual(4);
    for (let index = 0; index < count; index += 1) {
      const box = await controls.nth(index).boundingBox();
      expect(box).not.toBeNull();
      if (box && articleBox) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.x).toBeGreaterThanOrEqual(articleBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(articleBox.x + articleBox.width);
      }
    }
  });
}
