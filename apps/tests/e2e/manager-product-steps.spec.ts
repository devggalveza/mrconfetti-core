import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  createSeedCatalog,
  openCatalogApi,
  type CatalogFetchLogEntry,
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

async function expectVerticalField(scope: Locator, label: string) {
  const labelBox = await scope.getByText(label, { exact: true }).boundingBox();
  const controlBox = await scope.getByLabel(label).boundingBox();
  expect(labelBox).not.toBeNull();
  expect(controlBox).not.toBeNull();
  expect(labelBox!.y + labelBox!.height).toBeLessThanOrEqual(controlBox!.y + 1);
  return controlBox!;
}

async function expectFieldGrid(scope: Locator, labels: string[]) {
  const controls = [];
  for (const label of labels) {
    controls.push(await expectVerticalField(scope, label));
  }
  for (let index = 0; index < controls.length; index += 1) {
    const rowStart = controls[index - (index % 2)]!;
    expect(controls[index]!.y).toBeCloseTo(rowStart.y, 0);
    if (index % 2 === 1) {
      expect(controls[index]!.x).toBeGreaterThan(rowStart.x + rowStart.width);
    } else if (index >= 2) {
      expect(controls[index]!.y).toBeGreaterThan(controls[index - 2]!.y);
    }
  }
}

function createPosts(log: CatalogFetchLogEntry[]) {
  return log.filter(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"),
  );
}

async function openStepsToPreview(page: Page, name: string) {
  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre").fill(name);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
}

async function addDraftAttribute(page: Page, name: string) {
  await page
    .getByRole("region", { name: "Atributos de variante" })
    .getByRole("button", { name: "Agregar atributo" })
    .click();
  const form = page.getByRole("form", { name: "Agregar atributo" });
  await form.getByLabel("Nombre del atributo").fill(name);
  await form.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("renders a centered three-step form with a vertical name field and a floating action bar", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");

  await expect(page.getByRole("heading", { level: 1, name: "Nuevo producto" })).toHaveCount(1);
  await expect(
    page.getByText("Después de crearlo podrás cargar sus variantes y presentaciones."),
  ).toHaveCount(0);
  const breadcrumb = page.getByRole("navigation", { name: "Ruta de navegación" });
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Nuevo producto");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");

  const progress = page.getByRole("progressbar", { name: "Datos del producto" });
  await expect(progress).toHaveAttribute("aria-valuemin", "1");
  await expect(progress).toHaveAttribute("aria-valuemax", "3");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(progress).toHaveAttribute("aria-valuetext", "Paso 01/03");
  await expect(page.getByText("01/03")).toBeVisible();
  await expect(page.getByText("Información principal del producto")).toBeVisible();

  const actionBar = page.locator('[data-slot="form-action-bar"]');
  await expect(actionBar).toContainText("El producto todavía no se guardó");

  const form = page.getByRole("form", { name: "Datos del producto" });
  await expectFieldGrid(form, ["Nombre"]);
  await expect(page.getByRole("button", { name: "Crear producto" })).toHaveCount(0);

  const cancel = await page.getByRole("button", { name: "Cancelar" }).boundingBox();
  const next = await page.getByRole("button", { name: "Siguiente" }).boundingBox();
  const panel = await actionBar.boundingBox();
  expect(cancel).not.toBeNull();
  expect(next).not.toBeNull();
  expect(panel).not.toBeNull();
  expect(next!.x).toBeGreaterThan(cancel!.x);
  expect(Math.abs(next!.y - cancel!.y)).toBeLessThan(2);
  expect(panel!.x + panel!.width - (next!.x + next!.width)).toBeLessThan(20);

  const nameInput = page.getByLabel("Nombre");
  await nameInput.focus();
  await page.keyboard.press("Enter");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByText("Ingresá un nombre para el producto.")).toBeVisible();
  await expect(nameInput).toHaveAttribute("aria-invalid", "true");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
});

test("builds variants in a table draft, edits, removes and preserves them across steps before final save", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre").fill("Inflador");
  await page.getByLabel("Nombre").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("progressbar", { name: "Datos del producto" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await page.getByRole("button", { name: "Siguiente" }).click();

  const variantsProgress = page.getByRole("progressbar", { name: "Variantes" });
  await expect(variantsProgress).toHaveAttribute("aria-valuemax", "3");
  await expect(variantsProgress).toHaveAttribute("aria-valuenow", "2");
  await expect(variantsProgress).toHaveAttribute("aria-valuetext", "Paso 02/03");
  await expect(page.getByText("02/03")).toBeVisible();

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await expect(attributes.getByRole("heading", { name: "Atributos de variante" })).toBeVisible();
  await expect(
    attributes.getByText("Definí qué atributos describen las variantes del producto."),
  ).toBeVisible();
  await expect(
    attributes.getByText(
      "Todavía no definiste atributos de variante; las variantes pueden quedar sin atributos.",
    ),
  ).toBeVisible();
  await expect(variants).toBeVisible();
  await expect(variants.getByRole("columnheader", { name: "Variante" })).toBeVisible();
  await expect(variants.getByRole("columnheader", { name: "Acciones" })).toBeVisible();
  await expect(variants.getByText("Sin variantes")).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
  expect(api.products).toHaveLength(1);

  await addDraftAttribute(page, "Talla");
  await addDraftAttribute(page, "Color");
  await addDraftAttribute(page, "Diseño");
  await addDraftAttribute(page, "Material");
  const definedAttributes = page.getByRole("list", { name: "Atributos de variante definidos" });
  for (const name of ["Talla", "Color", "Diseño", "Material"]) {
    await expect(definedAttributes.getByRole("button", { name: `Renombrar atributo ${name}` })).toBeVisible();
    await expect(definedAttributes.getByRole("button", { name: `Quitar atributo ${name}` })).toBeVisible();
  }

  await page.getByRole("button", { name: "Nuevo" }).click();
  const addVariant = page.getByRole("form", { name: "Agregar variante" });
  await expectFieldGrid(addVariant, ["Talla", "Color", "Diseño", "Material"]);
  await addVariant.getByLabel("Talla").fill("M");
  await addVariant.getByLabel("Color").fill("Verde");
  await addVariant.getByLabel("Diseño").fill("Estrellas");
  await addVariant.getByLabel("Material").fill("Algodón");
  await addVariant.getByLabel("Color").focus();
  await page.keyboard.press("Enter");
  await expect(addVariant).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Variantes del producto", includeHidden: true })
      .getByText("Sin variantes"),
  ).toBeVisible();
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();

  await expect(page.getByRole("form", { name: "Agregar variante" })).toHaveCount(0);
  const firstRow = variants.getByRole("row").filter({ hasText: "Color: Verde" });
  await expect(firstRow).toBeVisible();
  await expect(firstRow.getByText("Color: Verde")).toBeVisible();
  await expect(firstRow.getByText("Diseño: Estrellas")).toBeVisible();
  await expect(firstRow.getByText("Material: Algodón")).toBeVisible();

  await page.getByRole("button", { name: "Nuevo" }).click();
  const secondVariant = page.getByRole("form", { name: "Agregar variante" });
  await secondVariant.getByLabel("Talla").fill("S");
  await secondVariant.getByLabel("Color").fill("Rojo");
  await secondVariant.getByLabel("Diseño").fill("Liso");
  await secondVariant.getByLabel("Material").fill("Látex");
  await secondVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(variants.locator("tbody tr")).toHaveCount(2);

  await firstRow.getByRole("button", { name: "Editar" }).click();
  const editVariant = page.getByRole("form", { name: "Editar variante" });
  await expectFieldGrid(editVariant, ["Talla", "Color", "Diseño", "Material"]);
  await expect(editVariant.getByLabel("Material")).toHaveValue("Algodón");
  await editVariant.getByLabel("Color").fill("Azul");
  await editVariant.getByRole("button", { name: "Guardar variante" }).click();
  await expect(page.getByRole("form", { name: "Editar variante" })).toHaveCount(0);
  await expect(variants.getByRole("row").filter({ hasText: "Color: Azul" })).toBeVisible();
  await expect(variants.locator("tbody tr")).toHaveCount(2);

  const secondRow = variants.getByRole("row").filter({ hasText: "Rojo" });
  await secondRow.getByRole("button", { name: "Quitar" }).click();
  await expect(variants.locator("tbody tr")).toHaveCount(1);
  await expect(variants.getByRole("row").filter({ hasText: "Rojo" })).toHaveCount(0);
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
  expect(api.products).toHaveLength(1);

  await page.getByRole("button", { name: "Siguiente" }).click();
  const previewProgress = page.getByRole("progressbar", { name: "Vista previa" });
  await expect(previewProgress).toHaveAttribute("aria-valuemax", "3");
  await expect(previewProgress).toHaveAttribute("aria-valuenow", "3");
  await expect(previewProgress).toHaveAttribute("aria-valuetext", "Paso 03/03");
  await expect(page.getByText("03/03")).toBeVisible();
  await expect(page.getByText("Inflador", { exact: true })).toBeVisible();
  const preview = page.getByRole("region", { name: "Vista previa del producto" });
  const previewRow = preview.getByRole("row").filter({ hasText: "Color: Azul" });
  await expect(previewRow).toBeVisible();
  await expect(previewRow).toContainText("Talla: M · Color: Azul · Diseño: Estrellas · Material: Algodón");
  await expect(page.getByRole("button", { name: "Anterior" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await expect(variants.locator("tbody tr")).toHaveCount(1);
  await expect(variants.getByRole("row").filter({ hasText: "Color: Azul" })).toBeVisible();
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByLabel("Nombre")).toHaveValue("Inflador");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Guardar" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inflador" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const detailVariants = page.getByRole("region", { name: "Variantes del producto" });
  const detailRow = detailVariants.getByRole("article").filter({ hasText: "Color: Azul" });
  await expect(detailRow).toBeVisible();
  await expect(detailRow.getByText("Talla: M")).toBeVisible();
  await expect(detailRow.getByRole("button", { name: "Editar variante" })).toBeVisible();
  await expect(
    detailRow.getByRole("button", { name: "Agregar presentación" }),
  ).toBeVisible();

  const posts = createPosts(await api.fetchLog());
  expect(posts).toHaveLength(1);
  expect(posts[0]?.credentials).toBe("include");
  expect(posts[0]?.body).toBe(
    JSON.stringify({
      name: "Inflador",
      variantAttributes: [
        { name: "Talla" },
        { name: "Color" },
        { name: "Diseño" },
        { name: "Material" },
      ],
      variants: [
        {
          attributes: [
            { attributeName: "Talla", value: "M" },
            { attributeName: "Color", value: "Azul" },
            { attributeName: "Diseño", value: "Estrellas" },
            { attributeName: "Material", value: "Algodón" },
          ],
        },
      ],
    }),
  );
  const created = api.products.find((product) => product.name === "Inflador");
  expect(created?.variantAttributes.map((attribute) => attribute.name)).toEqual([
    "Talla",
    "Color",
    "Diseño",
    "Material",
  ]);
  expect(created?.variants[0]?.attributes.map((entry) => entry.value)).toEqual([
    "M",
    "Azul",
    "Estrellas",
    "Algodón",
  ]);
});

test("creates and edits draft variants in a modal that discards changes on cancel and Escape", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: ADMIN });
  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre").fill("Inflador");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await addDraftAttribute(page, "Talla");
  await addDraftAttribute(page, "Color");

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const openNew = page.getByRole("button", { name: "Nuevo" });
  const addDialog = page.getByRole("dialog", { name: "Nueva variante" });

  await openNew.click();
  await expect(addDialog).toBeVisible();
  await expect(addDialog.getByLabel("Talla")).toBeFocused();
  await addDialog.getByLabel("Talla").fill("XL");
  await page.mouse.click(5, 5);
  await expect(addDialog.getByLabel("Talla")).toHaveValue("XL");
  await page.keyboard.press("Escape");
  await expect(addDialog).toHaveCount(0);
  await expect(openNew).toBeFocused();
  await expect(variants.getByText("Sin variantes")).toBeVisible();

  await openNew.click();
  await expect(addDialog.getByLabel("Talla")).toHaveValue("");
  await addDialog.getByLabel("Talla").fill("M");
  await addDialog.getByRole("button", { name: "Agregar variante" }).click();
  await expect(addDialog).toHaveCount(0);
  const row = variants.locator("tbody tr").filter({ hasText: "M" });
  await expect(row).toHaveCount(1);

  const editDialog = page.getByRole("dialog", { name: "Editar variante" });
  await row.getByRole("button", { name: "Editar" }).click();
  await editDialog.getByLabel("Color").fill("Rojo");
  await editDialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(editDialog).toHaveCount(0);
  await expect(variants.getByText("Color: Rojo")).toHaveCount(0);

  await row.getByRole("button", { name: "Editar" }).click();
  await expect(editDialog.getByLabel("Color")).toHaveValue("");
  await editDialog.getByLabel("Color").fill("Azul");
  await editDialog.getByRole("button", { name: "Guardar variante" }).click();
  await expect(editDialog).toHaveCount(0);
  await expect(variants.getByText("Color: Azul")).toBeVisible();
  await expect(variants.locator("tbody tr")).toHaveCount(1);
});

test("omits variants from the create request and preview when the draft has none", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await openStepsToPreview(page, "Producto sin variantes");

  await expect(page.getByRole("progressbar", { name: "Vista previa" })).toHaveAttribute(
    "aria-valuetext",
    "Paso 03/03",
  );
  const preview = page.getByRole("region", { name: "Vista previa del producto" });
  await expect(preview.getByText("Sin variantes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Producto sin variantes" }),
  ).toBeVisible();
  await expect(page.getByText("Este producto todavía no tiene variantes.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const posts = createPosts(await api.fetchLog());
  expect(posts).toHaveLength(1);
  expect(posts[0]?.body).toBe(JSON.stringify({ name: "Producto sin variantes" }));
  expect(api.products.find((product) => product.name === "Producto sin variantes")?.variants).toEqual(
    [],
  );
});

test("keeps the preview and draft when the final save is invalid or a duplicate variant", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: {
      createFailures: [400, { status: 409, message: "Catalog variant combination already exists for product" }],
    },
  });

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre").fill("Rechazado");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await addDraftAttribute(page, "Talla");
  await addDraftAttribute(page, "Color");
  await page.getByRole("button", { name: "Nuevo" }).click();
  const addVariant = page.getByRole("form", { name: "Agregar variante" });
  await addVariant.getByLabel("Talla").fill("M");
  await addVariant.getByLabel("Color").fill("Verde");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Guardar" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Nuevo producto" })).toBeVisible();
  await expect(page.getByText("Rechazado", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Vista previa del producto" }).getByText("Color: Verde")).toBeVisible();

  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  expect(createPosts(await api.fetchLog())).toHaveLength(2);

  await page.getByRole("button", { name: "Anterior" }).click();
  const row = page
    .getByRole("region", { name: "Variantes del producto" })
    .getByRole("row")
    .filter({ hasText: "Color: Verde" });
  await row.getByRole("button", { name: "Editar" }).click();
  const editVariant = page.getByRole("form", { name: "Editar variante" });
  await editVariant.getByLabel("Color").fill("Rojo");
  await editVariant.getByRole("button", { name: "Guardar variante" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Guardar" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Rechazado" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(3);
  const rejected = api.products.find((product) => product.name === "Rechazado");
  expect(rejected?.variants).toHaveLength(1);
  expect(rejected?.variants[0]?.attributes.map((entry) => entry.value)).toEqual([
    "M",
    "Rojo",
  ]);
});

test("guards the final save against duplicate submissions while pending", async ({ page }) => {
  test.setTimeout(20_000);
  const api = await openCatalogApi(page, { profile: ADMIN, stallCreate: true });

  await openStepsToPreview(page, "Inflador");

  await page.getByRole("button", { name: "Guardar" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  const saving = page.getByRole("button", { name: "Guardando…" });
  await expect(saving).toBeVisible();
  await expect(saving).toBeDisabled();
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
  expect(createPosts(await api.fetchLog())).toHaveLength(1);
});

test("keeps variants and presentations in cards with two-column modal forms and error recovery", async ({
  page,
}) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantFailures: [null, 503], presentationFailures: [503] },
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow).toBeVisible();
  const seedPresentation = seedRow
    .locator("li")
    .filter({ hasText: "Empaque cerrado · 100 unidades" });
  await expect(seedPresentation).toBeVisible();
  await expect(seedPresentation.getByText("Se vende completo: No")).toBeVisible();
  await expect(seedPresentation.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(seedPresentation.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(
    seedPresentation.getByRole("button", { name: "Editar presentación" }),
  ).toBeVisible();
  await expect(seedPresentation.getByRole("button", { name: "Editar precios" })).toBeVisible();
  await expect(
    seedPresentation.getByRole("button", { name: "Archivar presentación" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Agregar variante" }).click();
  const addVariant = page.getByRole("dialog").getByRole("form", { name: "Agregar variante" });
  await expectFieldGrid(addVariant, ["Talla", "Color", "Diseño", "Material"]);
  await addVariant.getByLabel("Talla").fill("#5");
  await addVariant.getByLabel("Color").fill("Rojo");
  await addVariant.getByLabel("Diseño").fill("Liso");
  await addVariant.getByLabel("Material").fill("Látex");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    addVariant
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();

  await addVariant.getByLabel("Color").fill("Azul");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  const uncertainVariant = addVariant.getByRole("alert").filter({
    hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.",
  });
  await expect(uncertainVariant).toBeVisible();
  await expect(
    uncertainVariant.getByRole("link", { name: "Revisar el catálogo" }),
  ).toHaveAttribute("href", "/catalogo");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();

  await expect(addVariant.getByRole("alert")).toHaveCount(0);
  const newRow = variants.getByRole("article").filter({ hasText: "Color: Azul" });
  await expect(newRow).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);

  await newRow.getByRole("button", { name: "Editar variante" }).click();
  const editVariant = page.getByRole("dialog").getByRole("form", { name: "Editar variante" });
  await expectFieldGrid(editVariant, ["Talla", "Color", "Diseño", "Material"]);
  await editVariant.getByRole("button", { name: "Cancelar" }).click();

  await newRow.getByRole("button", { name: "Agregar presentación" }).click();
  const addPresentation = page.getByRole("dialog").getByRole("form", {
    name: /Agregar presentación para variante/,
  });
  await expectFieldGrid(addPresentation, [
    "Tipo de presentación",
    "Unidades por presentación",
  ]);
  await addPresentation.getByLabel("Unidades por presentación").fill("0");
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    addPresentation.getByText("Ingresá una cantidad de unidades mayor a 0."),
  ).toBeVisible();

  await addPresentation.getByLabel("Tipo de presentación").selectOption("loose_units");
  await addPresentation.getByLabel("Unidades por presentación").fill("1");
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  const uncertainPresentation = addPresentation.getByRole("alert").filter({
    hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.",
  });
  await expect(uncertainPresentation).toBeVisible();
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();

  await expect(addPresentation.getByRole("alert")).toHaveCount(0);
  const newPresentation = newRow
    .locator("li")
    .filter({ hasText: "Unidades sueltas · 1 unidades" });
  await expect(newPresentation).toBeVisible();

  await newPresentation.getByRole("button", { name: "Editar presentación" }).click();
  const editPresentation = page.getByRole("dialog").getByRole("form", { name: "Editar presentación" });
  await expectFieldGrid(editPresentation, [
    "Tipo de presentación",
    "Unidades por presentación",
  ]);
  await editPresentation.getByRole("button", { name: "Cancelar" }).click();

  await newPresentation.getByRole("button", { name: "Editar precios" }).click();
  const editPrices = page.getByRole("dialog").getByRole("form", { name: "Editar precios" });
  await expectFieldGrid(editPrices, ["Precio de venta (Q)", "Costo (Q)"]);
  await editPrices.getByRole("button", { name: "Cancelar" }).click();
});

test("shows detail variants read-only for sales without costs, manage actions or a creation stepper", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo/product-1");

  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow).toBeVisible();
  await expect(seedRow.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar producto" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar producto" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
});

test("keeps archived variant and presentation states read-only with unarchive actions", async ({
  page,
}) => {
  const products = createSeedCatalog();
  const product = products[0]!;
  const variant = product.variants[0]!;
  variant.presentations[0]!.archivedAt = 1500;
  product.variants.push({
    id: "variant-2",
    productId: "product-1",
    attributes: [
      { attributeId: "attribute-1", value: "M" },
      { attributeId: "attribute-2", value: "Verde" },
    ],
    archivedAt: 1500,
    createdAt: 1400,
    updatedAt: 1400,
    presentations: [],
  });
  await openCatalogApi(page, { profile: ADMIN, products });

  await page.goto("/catalogo/product-1");

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const archivedVariant = variants.getByRole("article").filter({ hasText: "Color: Verde" });
  await expect(archivedVariant.getByText("Variante archivada")).toBeVisible();
  await expect(
    archivedVariant.getByRole("button", { name: "Desarchivar variante" }),
  ).toBeVisible();
  await expect(
    archivedVariant.getByRole("button", { name: "Editar variante" }),
  ).toHaveCount(0);
  await expect(archivedVariant.getByRole("button", { name: "Agregar presentación" })).toHaveCount(
    0,
  );

  const activeVariant = variants.getByRole("article").filter({ hasText: "Color: Rojo" });
  const archivedPresentation = activeVariant
    .locator("li")
    .filter({ hasText: "Empaque cerrado · 100 unidades" });
  await expect(archivedPresentation.getByText("Presentación archivada")).toBeVisible();
  await expect(
    archivedPresentation.getByRole("button", { name: "Desarchivar presentación" }),
  ).toBeVisible();
  await expect(
    archivedPresentation.getByRole("button", { name: "Editar presentación" }),
  ).toHaveCount(0);
  await expect(
    archivedPresentation.getByRole("button", { name: "Editar precios" }),
  ).toHaveCount(0);
  await expect(
    activeVariant.getByRole("button", { name: "Agregar presentación" }),
  ).toBeVisible();
});

test("keeps archived product detail read-only without a creation stepper", async ({ page }) => {
  const products = createSeedCatalog();
  const product = products[0]!;
  product.archivedAt = 1500;
  product.variants[0]!.archivedAt = 1500;
  product.variants[0]!.presentations[0]!.archivedAt = 1500;
  await openCatalogApi(page, { profile: ADMIN, products });

  await page.goto("/catalogo/product-1");

  await expect(page.getByText("Este producto está archivado y es de solo lectura.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow.getByText("Variante archivada")).toBeVisible();
  await expect(seedRow.getByText("Presentación archivada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Desarchivar producto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar producto" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
});
