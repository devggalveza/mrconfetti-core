import { expect, test, type Page } from "@playwright/test";
import {
  openCatalogApi,
  type MockProduct,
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

function customProduct(
  id: string,
  name: string,
  definitions: string[],
  variants: Array<{ id: string; values: Record<string, string> }>,
): MockProduct {
  const variantAttributes = definitions.map((definition, index) => ({
    id: `attribute-${id}-${index + 1}`,
    name: definition,
  }));
  return {
    id,
    name,
    variantAttributes,
    archivedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    variants: variants.map((variant, index) => ({
      id: variant.id,
      productId: id,
      attributes: definitions.flatMap((definition, definitionIndex) => {
        const value = variant.values[definition];
        return value === undefined
          ? []
          : [
              {
                attributeId: variantAttributes[definitionIndex]!.id,
                value,
              },
            ];
      }),
      archivedAt: null,
      createdAt: 1100 + index,
      updatedAt: 1100 + index,
      presentations: [],
    })),
  };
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

async function attributeNames(page: Page) {
  return page
    .getByRole("list", { name: "Atributos de variante definidos" })
    .locator("li p")
    .allTextContents();
}

test("creates a product with custom variant attributes and variants atomically", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");
  await page.getByLabel("Nombre").fill("Combo cumpleaños");
  await page.getByRole("button", { name: "Siguiente" }).click();

  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await expect(
    attributes.getByText(
      "Todavía no definiste atributos de variante; las variantes pueden quedar sin atributos.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Nuevo" }).click();
  await expect(page.getByRole("dialog", { name: "Nueva variante" })).toBeVisible();
  await expect(
    page.getByText("Todavía no hay atributos de variante; la variante se guardará sin atributos."),
  ).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

  await attributes.getByRole("button", { name: "Agregar atributo" }).click();
  const addAttribute = page.getByRole("form", { name: "Agregar atributo" });
  await addAttribute.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(addAttribute.getByText("Ingresá un nombre para el atributo.")).toBeVisible();
  await addAttribute.getByLabel("Nombre del atributo").fill("Sabor");
  await addAttribute.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await attributes.getByRole("button", { name: "Agregar atributo" }).click();
  const duplicateAttribute = page.getByRole("form", { name: "Agregar atributo" });
  await duplicateAttribute.getByLabel("Nombre del atributo").fill("sabor");
  await duplicateAttribute.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(
    duplicateAttribute.getByText("Ya existe un atributo con ese nombre para este producto."),
  ).toBeVisible();
  await duplicateAttribute.getByRole("button", { name: "Cancelar" }).click();

  await addDraftAttribute(page, "Tamaño");
  expect(await attributeNames(page)).toEqual(["Sabor", "Tamaño"]);

  await page.getByRole("button", { name: "Nuevo" }).click();
  const firstVariant = page.getByRole("form", { name: "Agregar variante" });
  await firstVariant.getByLabel("Sabor").fill("Chocolate");
  await firstVariant.getByLabel("Tamaño").fill("Grande");
  await firstVariant.getByRole("button", { name: "Agregar variante" }).click();
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  await expect(variants.getByRole("row").filter({ hasText: "Sabor: Chocolate · Tamaño: Grande" })).toBeVisible();

  await page.getByRole("button", { name: "Nuevo" }).click();
  const secondVariant = page.getByRole("form", { name: "Agregar variante" });
  await secondVariant.getByLabel("Sabor").fill("Vainilla");
  await secondVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(variants.getByRole("row").filter({ hasText: "Sabor: Vainilla" })).toBeVisible();

  await page.getByRole("button", { name: "Siguiente" }).click();
  const preview = page.getByRole("region", { name: "Vista previa del producto" });
  await expect(preview.getByRole("row").filter({ hasText: "Sabor: Chocolate · Tamaño: Grande" })).toBeVisible();
  await expect(preview.getByRole("row").filter({ hasText: "Sabor: Vainilla" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atributos de variante" })).toBeVisible();
  await expect(page.getByText("Sabor", { exact: true })).toBeVisible();
  await expect(page.getByText("Tamaño", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Combo cumpleaños" })).toBeVisible();

  const posts = (await api.fetchLog()).filter(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"),
  );
  expect(posts).toHaveLength(1);
  expect(posts[0]?.credentials).toBe("include");
  expect(JSON.parse(posts[0]?.body ?? "null")).toEqual({
    name: "Combo cumpleaños",
    variantAttributes: [{ name: "Sabor" }, { name: "Tamaño" }],
    variants: [
      {
        attributes: [
          { attributeName: "Sabor", value: "Chocolate" },
          { attributeName: "Tamaño", value: "Grande" },
        ],
      },
      {
        attributes: [{ attributeName: "Sabor", value: "Vainilla" }],
      },
    ],
  });

  const created = api.products.find((product) => product.name === "Combo cumpleaños");
  expect(created?.variantAttributes.map((attribute) => attribute.name)).toEqual(["Sabor", "Tamaño"]);
  expect(created?.variants.map((variant) => variant.attributes.map((entry) => entry.value))).toEqual([
    ["Chocolate", "Grande"],
    ["Vainilla"],
  ]);

  expect(await attributeNames(page)).toEqual(["Sabor", "Tamaño"]);
  const detailVariants = page.getByRole("region", { name: "Variantes del producto" });
  await expect(
    detailVariants.getByRole("article").filter({ hasText: "Sabor: Chocolate · Tamaño: Grande" }),
  ).toBeVisible();
  await expect(
    detailVariants.getByRole("article").filter({ hasText: "Sabor: Vainilla" }),
  ).toBeVisible();
  await expect(page.getByText(/Talla:/)).toHaveCount(0);
});

test("manages product attributes, resolves delete conflicts and edits dynamic variants", async ({ page }) => {
  const productA = customProduct(
    "product-a",
    "Torta personalizada",
    ["Ocasión"],
    [{ id: "variant-a1", values: { Ocasión: "Cumpleaños" } }],
  );
  const productB = customProduct(
    "product-b",
    "Ramo de flores",
    ["Flor", "Tamaño"],
    [{ id: "variant-b1", values: { Flor: "Rosa", Tamaño: "Grande" } }],
  );
  const api = await openCatalogApi(page, { profile: ADMIN, products: [productA, productB] });

  await page.goto("/catalogo/product-a");
  await expect(page.getByRole("heading", { level: 1, name: "Torta personalizada" })).toBeVisible();
  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await expect(attributes.getByText("Se completan en cada variante en este orden.")).toBeVisible();
  expect(await attributeNames(page)).toEqual(["Ocasión"]);

  await attributes.getByRole("button", { name: "Agregar atributo" }).click();
  const addForm = page.getByRole("form", { name: "Agregar atributo" });
  await addForm.getByLabel("Nombre del atributo").fill("Relleno");
  await addForm.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => attributeNames(page)).toEqual(["Ocasión", "Relleno"]);

  await attributes.getByRole("button", { name: "Agregar atributo" }).click();
  const duplicateForm = page.getByRole("form", { name: "Agregar atributo" });
  await duplicateForm.getByLabel("Nombre del atributo").fill("ocasión");
  await duplicateForm.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(
    duplicateForm.getByText("Ya existe un atributo con ese nombre para este producto."),
  ).toBeVisible();
  await duplicateForm.getByRole("button", { name: "Cancelar" }).click();

  const renameTrigger = attributes.getByRole("button", { name: "Renombrar atributo Relleno" });
  await renameTrigger.click();
  await expect(page.getByText("Cambiá el nombre de «Relleno».")).toBeVisible();
  const renameForm = page.getByRole("form", { name: "Renombrar atributo" });
  await renameForm.getByLabel("Nombre del atributo").fill("Relleno especial");
  await renameForm.getByRole("button", { name: "Guardar atributo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => attributeNames(page)).toEqual(["Ocasión", "Relleno especial"]);

  await attributes.getByRole("button", { name: "Renombrar atributo Relleno especial" }).click();
  const duplicateRename = page.getByRole("form", { name: "Renombrar atributo" });
  await duplicateRename.getByLabel("Nombre del atributo").fill("OCASIÓN");
  await duplicateRename.getByRole("button", { name: "Guardar atributo" }).click();
  await expect(
    duplicateRename.getByText("Ya existe un atributo con ese nombre para este producto."),
  ).toBeVisible();
  await duplicateRename.getByRole("button", { name: "Cancelar" }).click();

  await attributes.getByRole("button", { name: "Eliminar atributo Ocasión" }).click();
  await expect(page.getByText("¿Eliminar el atributo «Ocasión»?")).toBeVisible();
  await expect(
    page.getByText(
      "Se quitará de este producto. Si alguna variante tiene un valor, no se podrá eliminar.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "No se puede eliminar un atributo que ya tiene valores en variantes." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  expect(await attributeNames(page)).toEqual(["Ocasión", "Relleno especial"]);

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const firstCard = variants.getByRole("article").filter({ hasText: "Ocasión: Cumpleaños" });
  await firstCard.getByRole("button", { name: "Editar variante" }).click();
  const editForm = page.getByRole("form", { name: "Editar variante" });
  await expect(editForm.getByLabel("Ocasión")).toHaveValue("Cumpleaños");
  await expect(editForm.getByLabel("Relleno especial")).toHaveValue("");
  await editForm.getByLabel("Relleno especial").fill("Chocolate");
  await editForm.getByRole("button", { name: "Guardar variante" }).click();
  await expect(
    variants.getByRole("article").filter({ hasText: "Ocasión: Cumpleaños · Relleno especial: Chocolate" }),
  ).toBeVisible();

  const rellenoId = api.products
    .find((product) => product.id === "product-a")
    ?.variantAttributes.find((attribute) => attribute.name === "Relleno especial")?.id;
  const occasionId = "attribute-product-a-1";
  const variantPatches = (await api.fetchLog()).filter(
    (entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/variants/variant-a1"),
  );
  expect(variantPatches).toHaveLength(1);
  expect(JSON.parse(variantPatches[0]?.body ?? "null")).toEqual({
    attributes: [
      { attributeId: occasionId, value: "Cumpleaños" },
      { attributeId: rellenoId, value: "Chocolate" },
    ],
  });

  await variants
    .getByRole("article")
    .filter({ hasText: "Ocasión: Cumpleaños" })
    .getByRole("button", { name: "Editar variante" })
    .click();
  const clearForm = page.getByRole("form", { name: "Editar variante" });
  await clearForm.getByLabel("Ocasión").fill("Aniversario");
  await clearForm.getByLabel("Relleno especial").fill("");
  await clearForm.getByRole("button", { name: "Guardar variante" }).click();
  const updatedCard = variants.getByRole("article").filter({ hasText: "Ocasión: Aniversario" });
  await expect(updatedCard).toBeVisible();
  await expect(updatedCard.getByText(/Relleno especial:/)).toHaveCount(0);

  const allVariantPatches = (await api.fetchLog()).filter(
    (entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/variants/variant-a1"),
  );
  expect(allVariantPatches).toHaveLength(2);
  expect(JSON.parse(allVariantPatches[1]?.body ?? "null")).toEqual({
    attributes: [
      { attributeId: occasionId, value: "Aniversario" },
      { attributeId: rellenoId, value: null },
    ],
  });

  await page.getByRole("button", { name: "Agregar variante" }).click();
  const addVariant = page.getByRole("form", { name: "Agregar variante" });
  await addVariant.getByLabel("Ocasión").fill("Graduación");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    variants.getByRole("article").filter({ hasText: "Ocasión: Graduación" }),
  ).toBeVisible();
  const variantPosts = (await api.fetchLog()).filter(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products/product-a/variants"),
  );
  expect(variantPosts).toHaveLength(1);
  expect(JSON.parse(variantPosts[0]?.body ?? "null")).toEqual({
    attributes: [{ attributeId: occasionId, value: "Graduación" }],
  });

  await attributes.getByRole("button", { name: "Eliminar atributo Relleno especial" }).click();
  await expect(page.getByText("¿Eliminar el atributo «Relleno especial»?")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect.poll(() => attributeNames(page)).toEqual(["Ocasión"]);
  const deletes = (await api.fetchLog()).filter((entry) => entry.method === "DELETE");
  expect(deletes.map((entry) => new URL(entry.url).pathname)).toEqual([
    `/api/catalog/products/product-a/variant-attributes/${occasionId}`,
    `/api/catalog/products/product-a/variant-attributes/${rellenoId}`,
  ]);
  await expect(
    variants.getByRole("article").filter({ hasText: "Ocasión: Aniversario" }),
  ).toBeVisible();
  await expect(variants.getByText(/Relleno especial:/)).toHaveCount(0);

  await page.goto("/catalogo/product-b");
  await expect(page.getByRole("heading", { level: 1, name: "Ramo de flores" })).toBeVisible();
  expect(await attributeNames(page)).toEqual(["Flor", "Tamaño"]);
  await expect(page.getByText(/Ocasión|Relleno/)).toHaveCount(0);
  const otherVariants = page.getByRole("region", { name: "Variantes del producto" });
  await expect(
    otherVariants.getByRole("article").filter({ hasText: "Flor: Rosa · Tamaño: Grande" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Agregar variante" }).click();
  const otherAddVariant = page.getByRole("form", { name: "Agregar variante" });
  await expect(otherAddVariant.getByLabel("Flor")).toBeVisible();
  await expect(otherAddVariant.getByLabel("Tamaño")).toBeVisible();
  await expect(otherAddVariant.getByLabel("Ocasión")).toHaveCount(0);
  await otherAddVariant.getByRole("button", { name: "Cancelar" }).click();

  await page.goto("/catalogo");
  await page.getByLabel("Buscar producto o atributo").fill("rosa");
  await expect(page.getByRole("link", { name: "Ramo de flores" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Torta personalizada" })).toHaveCount(0);
  await page.getByLabel("Buscar producto o atributo").fill("graduacion");
  await expect(page.getByRole("link", { name: "Torta personalizada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ramo de flores" })).toHaveCount(0);

  await page.goto("/catalogo");
  await page.getByLabel("Buscar producto o atributo").fill("ramo rosa");
  await expect(page.getByRole("link", { name: "Ramo de flores" })).toBeVisible();
  await page.getByLabel("Buscar producto o atributo").fill("ramo rojo");
  await expect(page.getByText("No encontramos productos con esos criterios.")).toBeVisible();
  expect(api.products).toHaveLength(2);
});

test("maps attribute mutation failures and reloads after an uncertain delete", async ({ page }) => {
  const productA = customProduct(
    "product-a",
    "Torta personalizada",
    ["Ocasión"],
    [{ id: "variant-a1", values: { Ocasión: "Cumpleaños" } }],
  );
  const productC = customProduct("product-c", "Producto libre", ["Extra"], [
    { id: "variant-c1", values: {} },
  ]);
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    products: [productA, productC],
    failures: {
      attributeFailures: [403],
      attributeRenameFailures: [
        { status: 404, message: "Catalog variant attribute not found" },
      ],
      attributeDeleteFailures: [{ status: 503, apply: true }],
    },
  });

  await page.goto("/catalogo/product-a");
  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await attributes.getByRole("button", { name: "Agregar atributo" }).click();
  const addForm = page.getByRole("form", { name: "Agregar atributo" });
  await addForm.getByLabel("Nombre del atributo").fill("Nuevo");
  await addForm.getByRole("button", { name: "Agregar atributo" }).click();
  await expect(
    addForm.getByRole("alert").filter({ hasText: "No tenés permiso para modificar el catálogo." }),
  ).toBeVisible();
  await addForm.getByRole("button", { name: "Cancelar" }).click();

  await attributes.getByRole("button", { name: "Renombrar atributo Ocasión" }).click();
  const renameForm = page.getByRole("form", { name: "Renombrar atributo" });
  await renameForm.getByLabel("Nombre del atributo").fill("Otro");
  await renameForm.getByRole("button", { name: "Guardar atributo" }).click();
  await expect(
    renameForm
      .getByRole("alert")
      .filter({ hasText: "El atributo ya no existe. Recargá el producto e intentá de nuevo." }),
  ).toBeVisible();
  await renameForm.getByRole("button", { name: "Cancelar" }).click();
  expect(api.products.find((product) => product.id === "product-a")?.variantAttributes).toEqual([
    { id: "attribute-product-a-1", name: "Ocasión" },
  ]);

  await page.goto("/catalogo/product-c");
  await expect(page.getByRole("heading", { level: 1, name: "Producto libre" })).toBeVisible();
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  await expect(
    variants.getByRole("article").filter({ hasText: "Variante sin atributos" }),
  ).toBeVisible();
  const productAttributes = page.getByRole("region", { name: "Atributos de variante" });
  await productAttributes.getByRole("button", { name: "Eliminar atributo Extra" }).click();
  await expect(page.getByText("¿Eliminar el atributo «Extra»?")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si el atributo se eliminó; revisá el producto antes de reintentar.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(
    productAttributes.getByText("Este producto todavía no tiene atributos de variante."),
  ).toBeVisible();
  expect(api.products.find((product) => product.id === "product-c")?.variantAttributes).toEqual(
    [],
  );

  await page.getByRole("button", { name: "Editar variante" }).click();
  const editVariant = page.getByRole("dialog", { name: "Editar variante" });
  await expect(
    editVariant.getByText("Este producto no tiene atributos de variante definidos."),
  ).toBeVisible();
  await expect(editVariant.getByRole("button", { name: "Guardar variante" })).toBeDisabled();
  await editVariant.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    page.getByText(
      "Este producto no tiene atributos de variante definidos; la variante se agregará sin atributos.",
    ),
  ).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
});

test("keeps attribute management hidden for read-only sales access", async ({ page }) => {
  const productA = customProduct(
    "product-a",
    "Torta personalizada",
    ["Ocasión"],
    [{ id: "variant-a1", values: { Ocasión: "Cumpleaños" } }],
  );
  await openCatalogApi(page, { profile: SALES, products: [productA] });

  await page.goto("/catalogo/product-a");
  const attributes = page.getByRole("region", { name: "Atributos de variante" });
  await expect(attributes.getByText("Ocasión", { exact: true })).toBeVisible();
  await expect(attributes.getByRole("button", { name: "Agregar atributo" })).toHaveCount(0);
  await expect(attributes.getByRole("button", { name: "Renombrar atributo Ocasión" })).toHaveCount(0);
  await expect(attributes.getByRole("button", { name: "Eliminar atributo Ocasión" })).toHaveCount(0);
});
