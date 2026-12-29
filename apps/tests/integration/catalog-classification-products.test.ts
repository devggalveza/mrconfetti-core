import { afterEach, describe, expect, it } from "vitest";

import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const CATEGORIES_PATH = "/api/catalog/categories";
const TAGS_PATH = "/api/catalog/tags";
const PRODUCTS_PATH = "/api/catalog/products";
const categoryPath = (id: string) => `${CATEGORIES_PATH}/${id}`;
const archiveCategoryPath = (id: string) => `${CATEGORIES_PATH}/${id}/archive`;
const archiveTagPath = (id: string) => `${TAGS_PATH}/${id}/archive`;
const productPath = (id: string) => `${PRODUCTS_PATH}/${id}`;
const variantsPath = (id: string) => `${PRODUCTS_PATH}/${id}/variants`;
const presentationsPath = (id: string) => `/api/catalog/variants/${id}/presentations`;
const pricesPath = (id: string) => `/api/catalog/presentations/${id}/prices`;
const jsonHeaders = { "content-type": "application/json" };

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

interface CategoryBody {
  id: string;
  name: string;
  archivedAt: number | null;
  parentId: string | null;
  sortOrder: number;
  productCount: number;
}

interface TagBody {
  id: string;
  name: string;
  archivedAt: number | null;
  productCount: number;
}

interface ProductBody {
  id: string;
  name: string;
  archivedAt: number | null;
  category: {
    id: string;
    name: string;
    archivedAt: number | null;
    parent: { id: string; name: string; archivedAt: number | null } | null;
  } | null;
  tags: Array<{ id: string; name: string; archivedAt: number | null }>;
  variants: Array<{ presentations: Array<Record<string, unknown>> }>;
}

async function setup() {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  const admin = createCatalogApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
  const sales = createCatalogApp(database, {
    session: sessionFor("sales-1"),
    lookup: membershipFor(["sales"]),
  });
  return { database, admin, sales };
}

async function createCategory(
  app: ReturnType<typeof createCatalogApp>,
  body: { name: string; parentId?: string | null },
): Promise<CategoryBody> {
  const response = await app.request(CATEGORIES_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as CategoryBody;
}

async function createTag(
  app: ReturnType<typeof createCatalogApp>,
  name: string,
): Promise<TagBody> {
  const response = await app.request(TAGS_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as TagBody;
}

async function createProduct(
  app: ReturnType<typeof createCatalogApp>,
  body: { name: string; categoryId?: string | null; tagIds?: string[] },
): Promise<ProductBody> {
  const response = await app.request(PRODUCTS_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ProductBody;
}

async function listProducts(
  app: ReturnType<typeof createCatalogApp>,
  query = "",
): Promise<ProductBody[]> {
  const response = await app.request(`${PRODUCTS_PATH}${query}`);
  expect(response.status).toBe(200);
  return (await response.json()) as ProductBody[];
}

describe("catalog classification API product writes", () => {
  it("creates and edits products atomically with category and tags", async () => {
    const { admin } = await setup();
    const parent = await createCategory(admin, { name: "Globos" });
    const child = await createCategory(admin, {
      name: "Látex",
      parentId: parent.id,
    });
    const birthday = await createTag(admin, "Cumpleaños");
    const wedding = await createTag(admin, "Boda");

    const unclassified = await createProduct(admin, { name: "Sin clasificar" });
    expect(unclassified.category).toBeNull();
    expect(unclassified.tags).toEqual([]);

    const product = await createProduct(admin, {
      name: "Globo látex #5",
      categoryId: child.id,
      tagIds: [birthday.id, wedding.id],
    });
    expect(product.category).toEqual({
      id: child.id,
      name: "Látex",
      archivedAt: null,
      parent: { id: parent.id, name: "Globos", archivedAt: null },
    });
    expect(product.tags).toEqual([
      { id: wedding.id, name: "Boda", archivedAt: null },
      { id: birthday.id, name: "Cumpleaños", archivedAt: null },
    ]);

    const rename = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Globo látex #7" }),
    });
    expect(rename.status).toBe(200);
    const renamed = (await rename.json()) as ProductBody;
    expect(renamed.name).toBe("Globo látex #7");
    expect(renamed.category?.id).toBe(child.id);
    expect(renamed.tags.map((tag) => tag.id)).toEqual([wedding.id, birthday.id]);

    const clearCategory = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ categoryId: null }),
    });
    expect(clearCategory.status).toBe(200);
    const withoutCategory = (await clearCategory.json()) as ProductBody;
    expect(withoutCategory.category).toBeNull();
    expect(withoutCategory.tags.map((tag) => tag.id)).toEqual([wedding.id, birthday.id]);

    const replaceTags = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ categoryId: parent.id, tagIds: [wedding.id] }),
    });
    expect(replaceTags.status).toBe(200);
    const replaced = (await replaceTags.json()) as ProductBody;
    expect(replaced.category).toEqual({
      id: parent.id,
      name: "Globos",
      archivedAt: null,
      parent: null,
    });
    expect(replaced.tags).toEqual([{ id: wedding.id, name: "Boda", archivedAt: null }]);

    const clearTags = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ tagIds: [] }),
    });
    expect(clearTags.status).toBe(200);
    const withoutTags = (await clearTags.json()) as ProductBody;
    expect(withoutTags.category?.id).toBe(parent.id);
    expect(withoutTags.tags).toEqual([]);

    const beforeFailedCreate = await listProducts(admin);
    const failedCreate = await admin.request(PRODUCTS_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        name: "Producto inválido",
        categoryId: child.id,
        tagIds: [MISSING_ID],
      }),
    });
    expect(failedCreate.status).toBe(404);
    await expect(failedCreate.json()).resolves.toEqual({
      message: "Catalog tag not found",
    });
    const afterFailedCreate = await listProducts(admin);
    expect(afterFailedCreate).toHaveLength(beforeFailedCreate.length);

    const failedUpdate = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ categoryId: MISSING_ID, tagIds: [birthday.id] }),
    });
    expect(failedUpdate.status).toBe(404);
    await expect(failedUpdate.json()).resolves.toEqual({
      message: "Catalog category not found",
    });
    const reloaded = await admin.request(productPath(product.id));
    const reloadedBody = (await reloaded.json()) as ProductBody;
    expect(reloadedBody.category?.id).toBe(parent.id);
    expect(reloadedBody.tags).toEqual([]);

    const invalidUpdate = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(invalidUpdate.status).toBe(400);
    await expect(invalidUpdate.json()).resolves.toEqual({ message: "Invalid request" });
  });

  it("rejects assigning archived categories or tags to products", async () => {
    const { admin } = await setup();
    const emptyCategory = await createCategory(admin, { name: "Temporal" });
    const tag = await createTag(admin, "Temporal");
    const archivedCategory = await admin.request(archiveCategoryPath(emptyCategory.id), {
      method: "POST",
    });
    expect(archivedCategory.status).toBe(200);
    const archivedTag = await admin.request(archiveTagPath(tag.id), { method: "POST" });
    expect(archivedTag.status).toBe(200);

    const createWithArchivedCategory = await admin.request(PRODUCTS_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Globo", categoryId: emptyCategory.id }),
    });
    expect(createWithArchivedCategory.status).toBe(409);
    await expect(createWithArchivedCategory.json()).resolves.toEqual({
      message: "Catalog category is archived",
    });

    const createWithArchivedTag = await admin.request(PRODUCTS_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Globo", tagIds: [tag.id] }),
    });
    expect(createWithArchivedTag.status).toBe(409);
    await expect(createWithArchivedTag.json()).resolves.toEqual({
      message: "Catalog tag is archived",
    });

    const product = await createProduct(admin, { name: "Globo activo" });
    const updateWithArchivedCategory = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ categoryId: emptyCategory.id }),
    });
    expect(updateWithArchivedCategory.status).toBe(409);
    await expect(updateWithArchivedCategory.json()).resolves.toEqual({
      message: "Catalog category is archived",
    });

    const updateWithArchivedTag = await admin.request(productPath(product.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ tagIds: [tag.id] }),
    });
    expect(updateWithArchivedTag.status).toBe(409);
    await expect(updateWithArchivedTag.json()).resolves.toEqual({
      message: "Catalog tag is archived",
    });
    const reloaded = await admin.request(productPath(product.id));
    await expect(reloaded.json()).resolves.toMatchObject({
      category: null,
      tags: [],
    });
  });
});

describe("catalog classification API product reads and filters", () => {
  it("returns classification on both projections without cost leaks", async () => {
    const { admin, sales } = await setup();
    const parent = await createCategory(admin, { name: "Globos" });
    const child = await createCategory(admin, {
      name: "Látex",
      parentId: parent.id,
    });
    const tag = await createTag(admin, "Cumpleaños");
    const product = await createProduct(admin, {
      name: "Globo látex #5",
      categoryId: child.id,
      tagIds: [tag.id],
    });
    const variantResponse = await admin.request(variantsPath(product.id), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(variantResponse.status).toBe(201);
    const variant = (await variantResponse.json()) as { id: string };
    const presentationResponse = await admin.request(presentationsPath(variant.id), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "loose_units",
        unitsPerPresentation: 1,
        soldOnlyComplete: false,
      }),
    });
    expect(presentationResponse.status).toBe(201);
    const presentation = (await presentationResponse.json()) as { id: string };
    const pricesResponse = await admin.request(pricesPath(presentation.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ sellingPriceCentavos: 500, costCentavos: 300 }),
    });
    expect(pricesResponse.status).toBe(200);

    for (const app of [admin, sales]) {
      const single = await app.request(productPath(product.id));
      expect(single.status).toBe(200);
      const singleBody = (await single.json()) as ProductBody;
      expect(singleBody.category).toEqual({
        id: child.id,
        name: "Látex",
        archivedAt: null,
        parent: { id: parent.id, name: "Globos", archivedAt: null },
      });
      expect(singleBody.tags).toEqual([
        { id: tag.id, name: "Cumpleaños", archivedAt: null },
      ]);

      const listed = await listProducts(app);
      expect(listed).toHaveLength(1);
      expect(listed[0]?.category?.parent?.id).toBe(parent.id);
      expect(listed[0]?.tags.map((entry) => entry.id)).toEqual([tag.id]);
    }

    const salesProduct = await sales.request(productPath(product.id));
    const salesBody = await salesProduct.text();
    expect(salesBody).not.toContain("costCentavos");
    const salesList = await sales.request(PRODUCTS_PATH);
    expect(await salesList.text()).not.toContain("costCentavos");
    for (const [, path] of [
      ["GET", CATEGORIES_PATH],
      ["GET", categoryPath(child.id)],
      ["GET", TAGS_PATH],
    ] as const) {
      const response = await sales.request(path);
      expect(response.status).toBe(200);
      expect(await response.text()).not.toContain("costCentavos");
    }
    const salesSingle = (await (await sales.request(productPath(product.id))).json()) as ProductBody;
    expect(salesSingle.variants[0]?.presentations[0]).not.toHaveProperty("costCentavos");
  });

  it("filters by category with descendants, tag, uncategorized and combined options", async () => {
    const { admin } = await setup();
    const parent = await createCategory(admin, { name: "Globos" });
    const child = await createCategory(admin, {
      name: "Látex",
      parentId: parent.id,
    });
    const alpha = await createTag(admin, "Alfa");
    const beta = await createTag(admin, "Beta");

    const p1 = await createProduct(admin, {
      name: "Globo metalizado",
      categoryId: parent.id,
    });
    const p2 = await createProduct(admin, {
      name: "Globo látex rojo",
      categoryId: child.id,
      tagIds: [alpha.id, beta.id],
    });
    const p3 = await createProduct(admin, {
      name: "Globo sin categoría",
      tagIds: [alpha.id],
    });
    const p4 = await createProduct(admin, {
      name: "Globo archivado",
      categoryId: parent.id,
    });
    const p5 = await createProduct(admin, {
      name: "Globo látex especial",
      categoryId: child.id,
      tagIds: [beta.id],
    });
    const archiveResponse = await admin.request(`${productPath(p4.id)}/archive`, {
      method: "POST",
    });
    expect(archiveResponse.status).toBe(200);

    const byParent = await listProducts(admin, `?categoryId=${parent.id}`);
    expect(byParent.map((entry) => entry.id)).toEqual([p1.id, p2.id, p5.id]);
    const byChild = await listProducts(admin, `?categoryId=${child.id}`);
    expect(byChild.map((entry) => entry.id)).toEqual([p2.id, p5.id]);
    const byTag = await listProducts(admin, `?tagId=${alpha.id}`);
    expect(byTag.map((entry) => entry.id)).toEqual([p2.id, p3.id]);
    const uncategorized = await listProducts(admin, "?uncategorized=true");
    expect(uncategorized.map((entry) => entry.id)).toEqual([p3.id]);
    const filtered = await listProducts(
      admin,
      `?categoryId=${parent.id}&tagId=${beta.id}`,
    );
    expect(filtered.map((entry) => entry.id)).toEqual([p2.id, p5.id]);
    const combinedQuery = await listProducts(
      admin,
      `?categoryId=${parent.id}&tagId=${beta.id}&query=especial`,
    );
    expect(combinedQuery.map((entry) => entry.id)).toEqual([p5.id]);
    const activeDefault = await listProducts(admin, `?categoryId=${parent.id}`);
    expect(activeDefault.some((entry) => entry.id === p4.id)).toBe(false);
    const withArchived = await listProducts(
      admin,
      `?categoryId=${parent.id}&includeArchived=true`,
    );
    expect(withArchived.map((entry) => entry.id)).toEqual([p1.id, p2.id, p4.id, p5.id]);

    const firstPageResponse = await admin.request(
      `${PRODUCTS_PATH}?categoryId=${parent.id}&limit=2`,
    );
    expect(firstPageResponse.status).toBe(200);
    const firstPage = (await firstPageResponse.json()) as ProductBody[];
    expect(firstPage).toHaveLength(2);
    const secondPageResponse = await admin.request(
      `${PRODUCTS_PATH}?categoryId=${parent.id}&limit=2&after=${firstPage[1]!.id}`,
    );
    expect(secondPageResponse.status).toBe(200);
    const secondPage = (await secondPageResponse.json()) as ProductBody[];
    expect(secondPage.map((entry) => entry.id)).toEqual([p5.id]);
    const allPageIds = [...firstPage, ...secondPage].map((entry) => entry.id);
    expect(new Set(allPageIds).size).toBe(allPageIds.length);

    const conflictingFilters = await listProducts(
      admin,
      `?categoryId=${parent.id}&uncategorized=true`,
    );
    expect(conflictingFilters).toEqual([]);

    const invalidFilter = await admin.request(
      `${PRODUCTS_PATH}?uncategorized=maybe`,
    );
    expect(invalidFilter.status).toBe(400);
  });
});
