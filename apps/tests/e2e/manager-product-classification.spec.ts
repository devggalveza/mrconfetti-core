import { expect, test } from "@playwright/test";
import { continueCreate } from "./helpers/catalog-create-helpers";
import { openDetailTab } from "./helpers/catalog-detail";
import {
  createSeedCatalog,
  openCatalogApi,
  type MockCategory,
  type MockProfile,
  type MockProduct,
  type MockTag,
} from "./helpers/catalog-mock";

const ADMIN: MockProfile = {
  roles: ["administration"],
  capabilities: ["catalog:read", "catalog:manage", "costs:read"],
};

const SALES: MockProfile = {
  roles: ["sales"],
  capabilities: ["catalog:read"],
};

function seedCategories(): MockCategory[] {
  return [
    {
      id: "cat-globos",
      name: "Globos",
      parentId: null,
      sortOrder: 0,
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: "cat-latex",
      name: "Látex",
      parentId: "cat-globos",
      sortOrder: 0,
      archivedAt: null,
      createdAt: 1001,
      updatedAt: 1001,
    },
    {
      id: "cat-fiesta",
      name: "Fiesta",
      parentId: null,
      sortOrder: 1,
      archivedAt: null,
      createdAt: 1002,
      updatedAt: 1002,
    },
  ];
}

function seedTags(): MockTag[] {
  return [
    {
      id: "tag-cumple",
      name: "Cumpleaños",
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: "tag-boda",
      name: "Boda",
      archivedAt: null,
      createdAt: 1001,
      updatedAt: 1001,
    },
  ];
}

function seedProducts(): MockProduct[] {
  const products = createSeedCatalog();
  const first = products[0];
  if (first !== undefined) {
    first.categoryId = "cat-latex";
    first.tagIds = ["tag-cumple"];
  }
  products.push(
    {
      id: "product-2",
      name: "Serpentina verde",
      categoryId: null,
      tagIds: ["tag-boda"],
      variantAttributes: [],
      archivedAt: null,
      createdAt: 1001,
      updatedAt: 1001,
      variants: [],
    },
    {
      id: "product-3",
      name: "Globo fiesta",
      categoryId: "cat-globos",
      tagIds: ["tag-boda"],
      variantAttributes: [],
      archivedAt: null,
      createdAt: 1002,
      updatedAt: 1002,
      variants: [],
    },
    {
      id: "product-4",
      name: "Globo archivado",
      categoryId: "cat-globos",
      tagIds: ["tag-cumple"],
      variantAttributes: [],
      archivedAt: 1500,
      createdAt: 1003,
      updatedAt: 1003,
      variants: [],
    },
  );
  return products;
}

test("classifies a product in general data during creation and saves category and tags", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo/nuevo");
  await expect(page.getByRole("heading", { level: 1, name: "Datos del producto" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Datos del producto" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "5");

  await page.getByLabel("Nombre del producto").fill("Globo promocional");
  const fields = page.locator('[data-slot="classification-fields"]');
  await expect(fields.getByRole("combobox")).toHaveCount(2);
  await expect(fields.locator("select, input:not([type=hidden])")).toHaveCount(2);
  const category = fields.getByRole("combobox", { name: "Categoría" });
  await category.fill("latex globos");
  await expect(page.getByRole("option")).toHaveText(["Globos / Látex"]);
  await category.press("ArrowDown");
  await category.press("Enter");
  await expect(category).toHaveValue("Globos / Látex");

  const tags = fields.getByRole("combobox", { name: "Etiquetas" });
  await tags.fill("cumpleanos");
  await expect(page.getByRole("option")).toHaveText(["Cumpleaños"]);
  await page.getByRole("option", { name: "Cumpleaños" }).click();
  await tags.fill("Promo");
  await page.getByRole("option", { name: "Crear etiqueta «Promo»" }).click();
  await expect(page.getByRole("button", { name: "Quitar etiqueta Promo" })).toBeVisible();
  const promo = api.tags.find((tag) => tag.name === "Promo");
  expect(promo).toBeDefined();

  await continueCreate(page, 4);
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { name: "Globo promocional" })).toBeVisible();

  const post = (await api.fetchLog()).find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"),
  );
  expect(post?.body).toBeDefined();
  expect(JSON.parse(post?.body ?? "{}")).toMatchObject({
    name: "Globo promocional",
    categoryId: "cat-latex",
    tagIds: ["tag-cumple", promo?.id],
  });
  const created = api.products.find((product) => product.name === "Globo promocional");
  expect(created?.categoryId).toBe("cat-latex");
  expect(created?.tagIds).toEqual(["tag-cumple", promo?.id]);
});

test("edits product classification in detail with a partial PATCH and keeps archived products read-only", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  await expect(form.getByLabel("Categoría", { exact: true })).toHaveValue("Globos / Látex");
  await expect(form.getByRole("button", { name: "Quitar etiqueta Cumpleaños" })).toBeVisible();

  await form.getByLabel("Categoría", { exact: true }).click();
  await page.getByRole("option", { name: "Fiesta", exact: true }).click();
  await form.getByRole("combobox", { name: "Etiquetas" }).fill("boda");
  await page.getByRole("option", { name: "Boda", exact: true }).click();
  await form.getByRole("combobox", { name: "Etiquetas" }).press("Escape");
  await form.getByRole("button", { name: "Quitar etiqueta Cumpleaños" }).click();
  await form.getByRole("button", { name: "Actualizar" }).click();

  await expect
    .poll(async () => {
      const log = await api.fetchLog();
      return log
        .filter(
          (entry) =>
            entry.method === "PATCH" &&
            entry.url.endsWith("/api/catalog/products/product-1"),
        )
        .map((entry) => JSON.parse(entry.body ?? "{}"));
    })
    .toEqual([{ categoryId: "cat-fiesta", tagIds: ["tag-boda"] }]);
  expect(api.products[0]?.categoryId).toBe("cat-fiesta");
  expect(api.products[0]?.tagIds).toEqual(["tag-boda"]);

  await page.goto("/catalogo/product-4");
  await openDetailTab(page, "General");
  await expect(page.getByText("Este producto está archivado y es de solo lectura.")).toBeVisible();
  const archivedForm = page.getByRole("form", { name: "Datos del producto" });
  await expect(archivedForm.getByLabel("Categoría", { exact: true })).toBeDisabled();
  await expect(archivedForm.getByRole("combobox", { name: "Etiquetas" })).toBeDisabled();
  await expect(archivedForm.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
});

test("shows read-only classification for users without manage permission", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  await expect(form.getByLabel("Categoría", { exact: true })).toBeDisabled();
  await expect(form.getByRole("combobox", { name: "Etiquetas" })).toBeDisabled();
  await expect(form.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
});

test("filters the catalog by category subtree, tag, uncategorized and clears combined filters", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: SALES,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo?categoryId=cat-globos");
  await expect(page.getByLabel("Categoría", { exact: true })).toHaveValue("cat-globos");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toHaveCount(0);
  const firstRow = page.getByRole("row").filter({ hasText: "Globo metálico" });
  await expect(firstRow.getByText("Globos / Látex")).toBeVisible();

  await page.getByLabel("Mostrar archivados").check();
  await expect(page.getByRole("link", { name: "Globo archivado" })).toBeVisible();
  await page.getByLabel("Mostrar archivados").uncheck();
  await expect(page.getByRole("link", { name: "Globo archivado" })).toHaveCount(0);

  await page.getByLabel("Etiqueta", { exact: true }).selectOption("tag-boda");
  await expect(page).toHaveURL(/categoryId=cat-globos/);
  await expect(page).toHaveURL(/tagId=tag-boda/);
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toHaveCount(0);
  const combinedUrl = new URL(
    (await api.fetchLog())
      .filter((entry) => entry.method === "GET" && entry.url.includes("/api/catalog/products?"))
      .at(-1)?.url ?? "",
  );
  expect(combinedUrl.searchParams.get("categoryId")).toBe("cat-globos");
  expect(combinedUrl.searchParams.get("tagId")).toBe("tag-boda");

  await page.getByLabel("Sin categoría").check();
  await expect(page).toHaveURL(/uncategorized=true/);
  await expect(page).not.toHaveURL(/categoryId=/);
  await expect(page.getByLabel("Categoría", { exact: true })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toHaveCount(0);
  const uncategorizedRow = page.getByRole("row").filter({ hasText: "Serpentina verde" });
  await expect(uncategorizedRow.getByText("Sin categoría", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(page).not.toHaveURL(/categoryId=|tagId=|uncategorized=/);
  await expect(page.getByLabel("Categoría", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("Categoría", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Etiqueta", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Sin categoría")).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toBeVisible();
});

test("blocks archiving a product while classification edits are unsaved", async ({ page }) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  const category = form.getByLabel("Categoría", { exact: true });
  const status = form.getByLabel("Estado");
  const dirtyMessage = form.getByText(
    "Guardá los cambios del producto antes de cambiar el estado.",
  );

  await category.click();
  await page.getByRole("option", { name: "Fiesta", exact: true }).click();
  await status.selectOption("archived");
  await expect(dirtyMessage).toBeVisible();
  await expect(status).toHaveValue("active");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await form.getByRole("combobox", { name: "Etiquetas" }).fill("boda");
  await page.getByRole("option", { name: "Boda", exact: true }).click();
  await form.getByRole("combobox", { name: "Etiquetas" }).press("Escape");
  await status.selectOption("archived");
  await expect(dirtyMessage).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(api.products[0]?.archivedAt ?? null).toBeNull();

  await form.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await page.goto("/catalogo/product-1");
  await expect(category).toHaveValue("Globos / Látex");
  await expect(form.getByRole("button", { name: "Quitar etiqueta Boda" })).toHaveCount(0);
});

test("keeps a product's archived category visible when it is missing from active options", async ({
  page,
}) => {
  const products = seedProducts();
  const product = products.find((item) => item.id === "product-2");
  expect(product).toBeDefined();
  if (product !== undefined) {
    product.categoryId = "cat-vieja";
  }
  await openCatalogApi(page, {
    profile: ADMIN,
    categories: [
      ...seedCategories(),
      {
        id: "cat-vieja",
        name: "Temporada vieja",
        parentId: null,
        sortOrder: 5,
        archivedAt: 1600,
        createdAt: 1004,
        updatedAt: 1004,
      },
    ],
    tags: seedTags(),
    products,
  });

  await page.goto("/catalogo/product-2");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  const category = form.getByLabel("Categoría", { exact: true });
  await expect(category).toHaveValue("Temporada vieja (archivada)");
  await category.click();
  await page.getByRole("option", { name: "Fiesta", exact: true }).click();
  await category.click();
  await expect(page.getByRole("option")).toHaveText([
    "Sin categoría",
    "Globos",
    "Globos / Látex",
    "Fiesta",
  ]);
});

test("clears a typed search together with classification filters", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });

  await page.goto("/catalogo?categoryId=cat-globos");
  const search = page.getByLabel("Buscar producto o atributo");
  await search.fill("fiesta");
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toBeVisible();
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Serpentina verde" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globo fiesta" })).toBeVisible();
});

test("explains when classification filter options fail to load", async ({ page }) => {
  await openCatalogApi(page, {
    profile: SALES,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
    classificationFailures: { tags: [500] },
  });

  await page.goto("/catalogo");
  await expect(page.getByRole("link", { name: "Globo metálico" })).toBeVisible();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "No pudimos cargar las categorías y las etiquetas para filtrar." }),
  ).toBeVisible();
  await expect(page.getByLabel("Categoría", { exact: true })).toBeDisabled();
  await expect(page.getByLabel("Etiqueta", { exact: true })).toBeDisabled();
});

test("keeps product forms from submitting when Enter is pressed in classification searches", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });
  const patches = async () =>
    (await api.fetchLog()).filter(
      (entry) =>
        entry.method === "PATCH" &&
        entry.url.endsWith("/api/catalog/products/product-1"),
    );

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  await form.getByLabel("Categoría", { exact: true }).click();
  await page.getByRole("option", { name: "Fiesta", exact: true }).click();
  const categorySearch = form.getByRole("combobox", { name: "Categoría" });
  await categorySearch.fill("fiesta");
  await categorySearch.press("Enter");
  await page.waitForTimeout(200);
  expect(await patches()).toEqual([]);
  await form.getByRole("combobox", { name: "Etiquetas" }).fill("boda");
  await page.getByRole("option", { name: "Boda", exact: true }).click();
  await form.getByRole("combobox", { name: "Etiquetas" }).press("Escape");
  const tagSearch = form.getByRole("combobox", { name: "Etiquetas" });
  await tagSearch.fill("boda");
  await tagSearch.press("Enter");
  await page.waitForTimeout(200);
  expect(await patches()).toEqual([]);
});

test("keeps tag selections changed while a new tag is still being created", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    products: seedProducts(),
  });
  let releaseCreate = () => {};
  const createGate = new Promise<void>((resolve) => {
    releaseCreate = resolve;
  });
  await page.route("**/api/catalog/tags", async (route) => {
    if (route.request().method() === "POST") {
      await createGate;
    }
    await route.fallback();
  });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "General");
  const form = page.getByRole("form", { name: "Datos del producto" });
  await expect(form.getByRole("button", { name: "Quitar etiqueta Cumpleaños" })).toBeVisible();
  await form.getByRole("combobox", { name: "Etiquetas" }).fill("Promo");
  await page.getByRole("option", { name: "Crear etiqueta «Promo»" }).click();
  await expect(form.getByText("Creando…")).toBeVisible();
  await form.getByRole("combobox", { name: "Etiquetas" }).fill("boda");
  await page.getByRole("option", { name: "Boda", exact: true }).click();
  await form.getByRole("combobox", { name: "Etiquetas" }).press("Escape");
  await form.getByRole("button", { name: "Quitar etiqueta Cumpleaños" }).click();
  releaseCreate();
  await expect(form.getByRole("button", { name: "Quitar etiqueta Promo" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Quitar etiqueta Boda" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Quitar etiqueta Cumpleaños" })).toHaveCount(0);
  expect(api.tags.some((tag) => tag.name === "Promo")).toBe(true);
});
