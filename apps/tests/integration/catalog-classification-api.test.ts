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
const unarchiveCategoryPath = (id: string) => `${CATEGORIES_PATH}/${id}/unarchive`;
const tagPath = (id: string) => `${TAGS_PATH}/${id}`;
const archiveTagPath = (id: string) => `${TAGS_PATH}/${id}/archive`;
const unarchiveTagPath = (id: string) => `${TAGS_PATH}/${id}/unarchive`;
const jsonHeaders = { "content-type": "application/json" };

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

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
  body: { name: string; parentId?: string | null; sortOrder?: number },
) {
  const response = await app.request(CATEGORIES_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    name: string;
    archivedAt: number | null;
    parentId: string | null;
    sortOrder: number;
    productCount: number;
  };
}

async function createTag(app: ReturnType<typeof createCatalogApp>, name: string) {
  const response = await app.request(TAGS_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    name: string;
    archivedAt: number | null;
    productCount: number;
  };
}

async function createProduct(
  app: ReturnType<typeof createCatalogApp>,
  body: {
    name: string;
    categoryId?: string | null;
    tagIds?: string[];
  },
) {
  const response = await app.request(PRODUCTS_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    name: string;
    category: {
      id: string;
      name: string;
      archivedAt: number | null;
      parent: { id: string; name: string; archivedAt: number | null } | null;
    } | null;
    tags: Array<{ id: string; name: string; archivedAt: number | null }>;
  };
}

describe("catalog classification API authorization", () => {
  it("returns 401 without a session on classification reads and writes", async () => {
    const { database, admin } = await setup();
    const category = await createCategory(admin, { name: "Globos" });
    const tag = await createTag(admin, "Oferta");
    const app = createCatalogApp(database, { session: sessionFor(null) });
    const requests = [
      app.request(CATEGORIES_PATH),
      app.request(categoryPath(category.id)),
      app.request(CATEGORIES_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      app.request(categoryPath(category.id), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrada" }),
      }),
      app.request(archiveCategoryPath(category.id), { method: "POST" }),
      app.request(unarchiveCategoryPath(category.id), { method: "POST" }),
      app.request(TAGS_PATH),
      app.request(TAGS_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      app.request(tagPath(tag.id), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrada" }),
      }),
      app.request(archiveTagPath(tag.id), { method: "POST" }),
      app.request(unarchiveTagPath(tag.id), { method: "POST" }),
      app.request(`${PRODUCTS_PATH}?categoryId=${category.id}`),
    ];
    const responses = await Promise.all(requests);
    for (const response of responses) {
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
    }
  });

  it("returns 403 for sales on classification writes and allows classification reads", async () => {
    const { admin, sales } = await setup();
    const category = await createCategory(admin, { name: "Globos" });
    const tag = await createTag(admin, "Oferta");
    const writes = await Promise.all([
      sales.request(CATEGORIES_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      sales.request(categoryPath(category.id), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrada" }),
      }),
      sales.request(archiveCategoryPath(category.id), { method: "POST" }),
      sales.request(unarchiveCategoryPath(category.id), { method: "POST" }),
      sales.request(TAGS_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      sales.request(tagPath(tag.id), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrada" }),
      }),
      sales.request(archiveTagPath(tag.id), { method: "POST" }),
      sales.request(unarchiveTagPath(tag.id), { method: "POST" }),
    ]);
    for (const response of writes) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }

    const reads = await Promise.all([
      sales.request(CATEGORIES_PATH),
      sales.request(categoryPath(category.id)),
      sales.request(TAGS_PATH),
      sales.request(`${PRODUCTS_PATH}?uncategorized=true`),
    ]);
    for (const response of reads) {
      expect(response.status).toBe(200);
    }
    const categories = (await reads[0]!.json()) as Array<{ name: string }>;
    expect(categories.map((entry) => entry.name)).toEqual(["Globos"]);
    const tags = (await reads[2]!.json()) as Array<{ name: string }>;
    expect(tags.map((entry) => entry.name)).toEqual(["Oferta"]);
  });

  it("returns 403 for fulfillment on classification reads and writes", async () => {
    const { database, admin } = await setup();
    const category = await createCategory(admin, { name: "Globos" });
    const tag = await createTag(admin, "Oferta");
    const app = createCatalogApp(database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const responses = await Promise.all([
      app.request(CATEGORIES_PATH),
      app.request(categoryPath(category.id)),
      app.request(TAGS_PATH),
      app.request(CATEGORIES_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      app.request(TAGS_PATH, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nueva" }),
      }),
      app.request(archiveTagPath(tag.id), { method: "POST" }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
    }
  });
});

describe("catalog classification API categories", () => {
  it("creates, retrieves, lists, updates and counts a two-level hierarchy", async () => {
    const { admin } = await setup();
    const parent = await createCategory(admin, { name: "  Globos  " });
    expect(parent).toMatchObject({
      name: "Globos",
      archivedAt: null,
      parentId: null,
      sortOrder: 0,
      productCount: 0,
    });
    const child = await createCategory(admin, {
      name: "Globos de látex",
      parentId: parent.id,
      sortOrder: 2,
    });
    expect(child).toMatchObject({
      name: "Globos de látex",
      parentId: parent.id,
      sortOrder: 2,
      productCount: 0,
    });
    const otherParent = await createCategory(admin, { name: "Fiesta" });
    const otherChild = await createCategory(admin, {
      name: "Globos de látex",
      parentId: otherParent.id,
    });
    expect(otherChild.name).toBe("Globos de látex");

    const product = await createProduct(admin, {
      name: "Globo látex #5",
      categoryId: child.id,
    });
    expect(product.category).toEqual({
      id: child.id,
      name: "Globos de látex",
      archivedAt: null,
      parent: { id: parent.id, name: "Globos", archivedAt: null },
    });

    const fetched = await admin.request(categoryPath(parent.id));
    expect(fetched.status).toBe(200);
    await expect(fetched.json()).resolves.toMatchObject({
      id: parent.id,
      name: "Globos",
      parentId: null,
      productCount: 1,
    });

    const listed = await admin.request(CATEGORIES_PATH);
    expect(listed.status).toBe(200);
    const categories = (await listed.json()) as Array<{
      id: string;
      name: string;
      productCount: number;
    }>;
    expect(categories.find((entry) => entry.id === parent.id)?.productCount).toBe(1);
    expect(categories.find((entry) => entry.id === child.id)?.productCount).toBe(1);
    expect(categories.find((entry) => entry.id === otherParent.id)?.productCount).toBe(0);

    const searched = await admin.request(`${CATEGORIES_PATH}?query=latex`);
    expect(searched.status).toBe(200);
    const searchedCategories = (await searched.json()) as Array<{ id: string }>;
    expect(searchedCategories.map((entry) => entry.id).sort()).toEqual(
      [child.id, otherChild.id].sort(),
    );

    const updated = await admin.request(categoryPath(child.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "  Globos metálicos  ", sortOrder: 5 }),
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      id: child.id,
      name: "Globos metálicos",
      parentId: parent.id,
      sortOrder: 5,
      productCount: 1,
    });

    const missing = await admin.request(categoryPath(MISSING_ID));
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({ message: "Catalog category not found" });

    const missingPatch = await admin.request(categoryPath(MISSING_ID), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Fantasma" }),
    });
    expect(missingPatch.status).toBe(404);

    const emptyPatch = await admin.request(categoryPath(child.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(emptyPatch.status).toBe(400);
    await expect(emptyPatch.json()).resolves.toEqual({ message: "Invalid request" });
  });

  it("rejects duplicate sibling names and invalid hierarchy changes", async () => {
    const { admin } = await setup();
    const parent = await createCategory(admin, { name: "Globos" });
    const child = await createCategory(admin, {
      name: "Látex",
      parentId: parent.id,
    });
    const otherParent = await createCategory(admin, { name: "Fiesta" });

    const duplicate = await admin.request(CATEGORIES_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "LÁTEX", parentId: parent.id }),
    });
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toEqual({
      message: "Catalog category name already exists among its siblings",
    });

    const duplicateRoot = await admin.request(CATEGORIES_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "globos" }),
    });
    expect(duplicateRoot.status).toBe(409);

    const sibling = await createCategory(admin, {
      name: "Estrellas",
      parentId: parent.id,
    });
    const duplicateRename = await admin.request(categoryPath(child.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "estrellas" }),
    });
    expect(duplicateRename.status).toBe(409);
    expect(sibling.parentId).toBe(parent.id);

    const cycle = await admin.request(categoryPath(parent.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ parentId: child.id }),
    });
    expect(cycle.status).toBe(400);
    await expect(cycle.json()).resolves.toEqual({
      message: "Catalog category parent would exceed two levels or create a cycle",
    });

    const selfParent = await admin.request(categoryPath(parent.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ parentId: parent.id }),
    });
    expect(selfParent.status).toBe(400);

    const thirdLevel = await admin.request(CATEGORIES_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Metálicos", parentId: child.id }),
    });
    expect(thirdLevel.status).toBe(400);
    await expect(thirdLevel.json()).resolves.toEqual({
      message: "Catalog category parent would exceed two levels or create a cycle",
    });

    const moveUnderOtherParent = await admin.request(categoryPath(child.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ parentId: otherParent.id }),
    });
    expect(moveUnderOtherParent.status).toBe(200);
    await expect(moveUnderOtherParent.json()).resolves.toMatchObject({
      parentId: otherParent.id,
    });

    const missingParent = await admin.request(CATEGORIES_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Suelto", parentId: MISSING_ID }),
    });
    expect([400, 404]).toContain(missingParent.status);
  });

  it("blocks archiving categories with children or active products and restores them", async () => {
    const { admin } = await setup();
    const parent = await createCategory(admin, { name: "Globos" });
    const child = await createCategory(admin, {
      name: "Látex",
      parentId: parent.id,
    });
    const product = await createProduct(admin, {
      name: "Globo látex #5",
      categoryId: child.id,
    });

    const blockedByChildren = await admin.request(archiveCategoryPath(parent.id), {
      method: "POST",
    });
    expect(blockedByChildren.status).toBe(409);
    await expect(blockedByChildren.json()).resolves.toEqual({
      message: "Catalog category with children cannot be archived",
    });

    const blockedByProducts = await admin.request(archiveCategoryPath(child.id), {
      method: "POST",
    });
    expect(blockedByProducts.status).toBe(409);
    await expect(blockedByProducts.json()).resolves.toEqual({
      message: "Catalog category with active products cannot be archived",
    });

    const archiveProduct = await admin.request(
      `${PRODUCTS_PATH}/${product.id}/archive`,
      { method: "POST" },
    );
    expect(archiveProduct.status).toBe(200);

    const archived = await admin.request(archiveCategoryPath(child.id), {
      method: "POST",
    });
    expect(archived.status).toBe(200);
    const archivedBody = (await archived.json()) as {
      id: string;
      archivedAt: number | null;
    };
    expect(archivedBody.id).toBe(child.id);
    expect(archivedBody.archivedAt).toEqual(expect.any(Number));

    const defaultList = await admin.request(CATEGORIES_PATH);
    const defaultCategories = (await defaultList.json()) as Array<{ id: string }>;
    expect(defaultCategories.some((entry) => entry.id === child.id)).toBe(false);
    const allList = await admin.request(`${CATEGORIES_PATH}?includeArchived=true`);
    const allCategories = (await allList.json()) as Array<{ id: string }>;
    expect(allCategories.some((entry) => entry.id === child.id)).toBe(true);

    const unarchived = await admin.request(unarchiveCategoryPath(child.id), {
      method: "POST",
    });
    expect(unarchived.status).toBe(200);
    await expect(unarchived.json()).resolves.toMatchObject({
      id: child.id,
      archivedAt: null,
    });

    const missingArchive = await admin.request(archiveCategoryPath(MISSING_ID), {
      method: "POST",
    });
    expect(missingArchive.status).toBe(404);
  });
});

describe("catalog classification API tags", () => {
  it("creates, lists, updates, archives and counts tags", async () => {
    const { admin } = await setup();
    const tag = await createTag(admin, "  Cumpleaños  ");
    expect(tag).toMatchObject({
      name: "Cumpleaños",
      archivedAt: null,
      productCount: 0,
    });
    const other = await createTag(admin, "Boda");

    const duplicate = await admin.request(TAGS_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "cumpleaños" }),
    });
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toEqual({
      message: "Catalog tag name already exists",
    });

    const product = await createProduct(admin, {
      name: "Globo cumpleaños",
      tagIds: [tag.id, other.id],
    });
    expect(product.tags).toEqual([
      { id: other.id, name: "Boda", archivedAt: null },
      { id: tag.id, name: "Cumpleaños", archivedAt: null },
    ]);

    const listed = await admin.request(TAGS_PATH);
    expect(listed.status).toBe(200);
    const tags = (await listed.json()) as Array<{
      id: string;
      name: string;
      productCount: number;
    }>;
    expect(tags.find((entry) => entry.id === tag.id)?.productCount).toBe(1);
    expect(tags.find((entry) => entry.id === other.id)?.productCount).toBe(1);

    const searched = await admin.request(`${TAGS_PATH}?query=cumple`);
    expect(searched.status).toBe(200);
    await expect(searched.json()).resolves.toEqual([
      expect.objectContaining({ id: tag.id }),
    ]);

    const renamed = await admin.request(tagPath(tag.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "  Fiesta  " }),
    });
    expect(renamed.status).toBe(200);
    await expect(renamed.json()).resolves.toMatchObject({
      id: tag.id,
      name: "Fiesta",
      productCount: 1,
    });

    const emptyPatch = await admin.request(tagPath(tag.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(emptyPatch.status).toBe(400);

    const missingPatch = await admin.request(tagPath(MISSING_ID), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Fantasma" }),
    });
    expect(missingPatch.status).toBe(404);

    const archived = await admin.request(archiveTagPath(other.id), { method: "POST" });
    expect(archived.status).toBe(200);
    const archivedBody = (await archived.json()) as {
      id: string;
      archivedAt: number | null;
    };
    expect(archivedBody.id).toBe(other.id);
    expect(archivedBody.archivedAt).toEqual(expect.any(Number));

    const fetchedProduct = await admin.request(`${PRODUCTS_PATH}/${product.id}`);
    expect(fetchedProduct.status).toBe(200);
    const productBody = (await fetchedProduct.json()) as {
      tags: Array<{ id: string; name: string; archivedAt: number | null }>;
    };
    expect(productBody.tags).toEqual([
      {
        id: other.id,
        name: "Boda",
        archivedAt: expect.any(Number),
      },
      { id: tag.id, name: "Fiesta", archivedAt: null },
    ]);

    const defaultList = await admin.request(TAGS_PATH);
    const defaultTags = (await defaultList.json()) as Array<{ id: string }>;
    expect(defaultTags.some((entry) => entry.id === other.id)).toBe(false);
    const allList = await admin.request(`${TAGS_PATH}?includeArchived=true`);
    const allTags = (await allList.json()) as Array<{ id: string }>;
    expect(allTags.some((entry) => entry.id === other.id)).toBe(true);

    const otherProduct = await createProduct(admin, { name: "Globo nuevo" });
    const assignArchived = await admin.request(
      `${PRODUCTS_PATH}/${otherProduct.id}`,
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ tagIds: [other.id] }),
      },
    );
    expect(assignArchived.status).toBe(409);
    await expect(assignArchived.json()).resolves.toEqual({
      message: "Catalog tag is archived",
    });

    const unarchived = await admin.request(unarchiveTagPath(other.id), {
      method: "POST",
    });
    expect(unarchived.status).toBe(200);
    await expect(unarchived.json()).resolves.toMatchObject({
      id: other.id,
      archivedAt: null,
    });

    const missingArchive = await admin.request(archiveTagPath(MISSING_ID), {
      method: "POST",
    });
    expect(missingArchive.status).toBe(404);
  });
});
