import { DatabaseSync } from "node:sqlite";

import { afterEach, describe, expect, it } from "vitest";

import {
  createCategory,
  createTag,
  getCategory,
  listCategories,
  listTags,
  setCategoryArchived,
  setTagArchived,
  updateCategory,
  updateTag,
} from "../../../packages/db/src/catalog/classification";
import {
  archiveProduct,
  createProduct,
  getProductForAdministration,
  getProductForSales,
  listCatalogForAdministration,
  listCatalogForSales,
  unarchiveProduct,
  updateProduct,
} from "../../../packages/db/src/catalog/catalog";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import {
  createMigratedDatabaseFile,
  createMigratedDatabaseFileThrough,
  migrateDatabase,
  type MigratedDatabaseFile,
} from "./helpers/migrations";
import { openStaffClient } from "./helpers/staff";

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];
const MEASURED_ARCHIVES: MigratedDatabaseFile[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
  for (const file of MEASURED_ARCHIVES.splice(0)) await file.dispose();
});

async function openDatabase(): Promise<CatalogTestDatabase> {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
    throw error;
  }
  throw new Error("Expected operation to fail");
}

describe("catalog classification persistence", () => {
  it("keeps category names unique among siblings and enforces the two level hierarchy", async () => {
    const database = await openDatabase();
    const root = await createCategory(database.db, {
      name: "  Globos  ",
      sortOrder: 2,
      now: 1000,
    });
    expect(root).toEqual({
      id: expect.any(String),
      name: "Globos",
      archivedAt: null,
      parentId: null,
      sortOrder: 2,
      productCount: 0,
    });
    expect(
      await errorCode(createCategory(database.db, { name: "globos", now: 1001 })),
    ).toBe("DUPLICATE_CATEGORY");

    const otherRoot = await createCategory(database.db, {
      name: "Decoración",
      sortOrder: 1,
      now: 1002,
    });
    const child = await createCategory(database.db, {
      name: "globos",
      parentId: root.id,
      now: 1003,
    });
    expect(child.parentId).toBe(root.id);
    expect(
      await errorCode(
        createCategory(database.db, { name: "GLOBOS", parentId: root.id, now: 1004 }),
      ),
    ).toBe("DUPLICATE_CATEGORY");
    expect(
      await errorCode(
        createCategory(database.db, { name: "Nieto", parentId: child.id, now: 1005 }),
      ),
    ).toBe("INVALID_CATEGORY_PARENT");
    expect(
      await errorCode(
        createCategory(database.db, { name: "Huérfano", parentId: root.id, sortOrder: -1 }),
      ),
    ).toBe("INVALID_INPUT");

    expect(
      await errorCode(updateCategory(database.db, root.id, { parentId: root.id })),
    ).toBe("INVALID_CATEGORY_PARENT");
    expect(
      await errorCode(updateCategory(database.db, root.id, { parentId: otherRoot.id })),
    ).toBe("INVALID_CATEGORY_PARENT");
    expect(
      await errorCode(
        updateCategory(database.db, "99999999-9999-4999-8999-999999999999", { name: "X" }),
      ),
    ).toBe("CATEGORY_NOT_FOUND");
    expect(await errorCode(updateCategory(database.db, root.id, {}))).toBe("INVALID_INPUT");

    expect(await getCategory(database.db, child.id)).toMatchObject({
      id: child.id,
      name: "globos",
      parentId: root.id,
    });
    expect(
      await getCategory(database.db, "99999999-9999-4999-8999-999999999999"),
    ).toBeNull();

    const listed = await listCategories(database.db);
    expect(listed.map((category) => [category.name, category.parentId])).toEqual([
      ["Decoración", null],
      ["Globos", null],
      ["globos", root.id],
    ]);
    const searched = await listCategories(database.db, { query: "GLOB" });
    expect(searched.map((category) => category.name)).toEqual(["Globos", "globos"]);

    const moved = await updateCategory(database.db, child.id, {
      name: "Globos metálicos",
      parentId: otherRoot.id,
      sortOrder: 5,
      now: 1100,
    });
    expect(moved).toMatchObject({
      id: child.id,
      name: "Globos metálicos",
      parentId: otherRoot.id,
      sortOrder: 5,
    });
    const detached = await updateCategory(database.db, child.id, { parentId: null });
    expect(detached.parentId).toBeNull();
  });

  it("blocks archiving categories with children or active products and keeps historic links", async () => {
    const database = await openDatabase();
    const root = await createCategory(database.db, { name: "Globos", now: 1000 });
    const child = await createCategory(database.db, {
      name: "Metálicos",
      parentId: root.id,
      now: 1000,
    });
    expect(
      await errorCode(setCategoryArchived(database.db, root.id, true)),
    ).toBe("CATEGORY_HAS_CHILDREN");

    const first = await createProduct(database.db, {
      name: "Globo plateado",
      categoryId: child.id,
      now: 2000,
    });
    const second = await createProduct(database.db, { name: "Globo rojo", now: 2001 });
    expect(
      await errorCode(setCategoryArchived(database.db, child.id, true)),
    ).toBe("CATEGORY_HAS_PRODUCTS");
    expect(
      await errorCode(
        updateProduct(database.db, {
          productId: second.id,
          categoryId: "99999999-9999-4999-8999-999999999999",
        }),
      ),
    ).toBe("CATEGORY_NOT_FOUND");

    const activeChild = await createCategory(database.db, {
      name: "Temporal",
      parentId: root.id,
      now: 1001,
    });
    await createProduct(database.db, { name: "Globo temporal", categoryId: activeChild.id });

    await archiveProduct(database.db, { productId: first.id, now: 3000 });
    const archivedChild = await setCategoryArchived(database.db, child.id, true, 4000);
    expect(archivedChild.archivedAt).toBe(4000);
    expect(await setCategoryArchived(database.db, child.id, true, 5000)).toEqual(archivedChild);
    expect(
      await errorCode(updateCategory(database.db, child.id, { name: "Otro" })),
    ).toBe("CATEGORY_ARCHIVED");

    const listed = await listCategories(database.db, { query: "Metálicos" });
    expect(listed).toEqual([]);
    const withArchived = await listCategories(database.db, {
      query: "Metálicos",
      includeArchived: true,
    });
    expect(withArchived).toEqual([archivedChild]);

    const product = await getProductForAdministration(database.db, first.id);
    expect(product?.category).toEqual({
      id: child.id,
      name: "Metálicos",
      archivedAt: 4000,
      parent: { id: root.id, name: "Globos", archivedAt: null },
    });
    expect(
      await errorCode(
        updateProduct(database.db, { productId: second.id, categoryId: child.id }),
      ),
    ).toBe("CATEGORY_ARCHIVED");
    expect(
      await updateProduct(database.db, {
        productId: second.id,
        categoryId: root.id,
      }),
    ).toMatchObject({ category: { id: root.id } });

    expect(
      await errorCode(
        createCategory(database.db, { name: "Sub", parentId: child.id }),
      ),
    ).toBe("CATEGORY_ARCHIVED");

    const restored = await setCategoryArchived(database.db, child.id, false, 6000);
    expect(restored.archivedAt).toBeNull();
    const productAfter = await unarchiveProduct(database.db, { productId: first.id, now: 6100 });
    expect(productAfter.category).toMatchObject({ id: child.id, archivedAt: null });
  });

  it("keeps tag names unique case-insensitively and preserves historical associations", async () => {
    const database = await openDatabase();
    const tag = await createTag(database.db, { name: "  Oferta ", now: 1000 });
    expect(tag).toEqual({
      id: expect.any(String),
      name: "Oferta",
      archivedAt: null,
      productCount: 0,
    });
    expect(await errorCode(createTag(database.db, { name: "OFERTA" }))).toBe("DUPLICATE_TAG");

    const promo = await createTag(database.db, { name: "Promo", now: 1001 });
    expect(await errorCode(updateTag(database.db, promo.id, { name: "oferta" }))).toBe(
      "DUPLICATE_TAG",
    );
    const renamed = await updateTag(database.db, promo.id, { name: "Promoción", now: 1002 });
    expect(renamed.name).toBe("Promoción");
    expect(
      await errorCode(
        updateTag(database.db, "99999999-9999-4999-8999-999999999999", { name: "X" }),
      ),
    ).toBe("TAG_NOT_FOUND");

    const first = await createProduct(database.db, {
      name: "Globo plateado",
      tagIds: [tag.id, promo.id],
      now: 2000,
    });
    const second = await createProduct(database.db, { name: "Inflador", now: 2001 });
    expect(first.tags.map((entry) => entry.name)).toEqual(["Oferta", "Promoción"]);
    expect((await listTags(database.db)).map((entry) => [entry.name, entry.productCount])).toEqual([
      ["Oferta", 1],
      ["Promoción", 1],
    ]);

    const archived = await setTagArchived(database.db, tag.id, true, 3000);
    expect(archived.archivedAt).toBe(3000);
    expect(await setTagArchived(database.db, tag.id, true, 4000)).toEqual(archived);
    expect(await errorCode(updateTag(database.db, tag.id, { name: "Otra" }))).toBe("TAG_ARCHIVED");

    const kept = await updateProduct(database.db, { productId: first.id, name: "Globo plateado XL" });
    expect(kept.tags).toEqual([
      { id: tag.id, name: "Oferta", archivedAt: 3000 },
      { id: promo.id, name: "Promoción", archivedAt: null },
    ]);
    expect(
      await errorCode(updateProduct(database.db, { productId: second.id, tagIds: [tag.id] })),
    ).toBe("TAG_ARCHIVED");
    expect(
      await errorCode(createProduct(database.db, { name: "Nuevo", tagIds: [tag.id] })),
    ).toBe("TAG_ARCHIVED");

    const cleared = await updateProduct(database.db, { productId: first.id, tagIds: [promo.id] });
    expect(cleared.tags).toEqual([{ id: promo.id, name: "Promoción", archivedAt: null }]);
    expect(
      await errorCode(updateProduct(database.db, { productId: first.id, tagIds: [tag.id] })),
    ).toBe("TAG_ARCHIVED");

    expect(await listTags(database.db)).toEqual([
      { id: promo.id, name: "Promoción", archivedAt: null, productCount: 1 },
    ]);
    expect(await listTags(database.db, { includeArchived: true })).toEqual([
      { id: tag.id, name: "Oferta", archivedAt: 3000, productCount: 0 },
      { id: promo.id, name: "Promoción", archivedAt: null, productCount: 1 },
    ]);
    expect(await listTags(database.db, { query: "promo", includeArchived: false })).toEqual([
      { id: promo.id, name: "Promoción", archivedAt: null, productCount: 1 },
    ]);
    await setTagArchived(database.db, tag.id, false, 5000);
    const reassigned = await updateProduct(database.db, {
      productId: first.id,
      tagIds: [tag.id, promo.id],
    });
    expect(reassigned.tags.map((entry) => entry.name)).toEqual(["Oferta", "Promoción"]);
  });

  it("assigns and clears product classification atomically", async () => {
    const database = await openDatabase();
    const root = await createCategory(database.db, { name: "Globos", now: 1000 });
    const tag = await createTag(database.db, { name: "Oferta", now: 1000 });
    const extra = await createTag(database.db, { name: "Nuevo", now: 1000 });

    expect(
      await errorCode(
        createProduct(database.db, {
          name: "Huérfano",
          categoryId: "99999999-9999-4999-8999-999999999999",
        }),
      ),
    ).toBe("CATEGORY_NOT_FOUND");
    expect(
      await errorCode(
        createProduct(database.db, {
          name: "Huérfano",
          tagIds: ["99999999-9999-4999-8999-999999999999"],
        }),
      ),
    ).toBe("TAG_NOT_FOUND");
    expect(
      await errorCode(
        createProduct(database.db, { name: "Duplicado", tagIds: [tag.id, tag.id] }),
      ),
    ).toBe("INVALID_INPUT");
    expect(await listCatalogForAdministration(database.db, { includeArchived: true })).toEqual([]);

    const created = await createProduct(database.db, {
      name: "Globo plateado",
      categoryId: root.id,
      tagIds: [tag.id, extra.id],
      now: 2000,
    });
    expect(created).toMatchObject({
      name: "Globo plateado",
      category: { id: root.id, name: "Globos", archivedAt: null, parent: null },
      tags: [
        { id: extra.id, name: "Nuevo", archivedAt: null },
        { id: tag.id, name: "Oferta", archivedAt: null },
      ],
    });

    const renamed = await updateProduct(database.db, {
      productId: created.id,
      name: "Globo plateado XL",
      now: 2100,
    });
    expect(renamed).toMatchObject({
      name: "Globo plateado XL",
      category: { id: root.id },
      tags: [{ id: extra.id }, { id: tag.id }],
    });

    expect(
      await errorCode(
        updateProduct(database.db, {
          productId: created.id,
          name: "No guardado",
          tagIds: ["99999999-9999-4999-8999-999999999999"],
        }),
      ),
    ).toBe("TAG_NOT_FOUND");
    const unchanged = await getProductForAdministration(database.db, created.id);
    expect(unchanged?.name).toBe("Globo plateado XL");
    expect(unchanged?.tags).toHaveLength(2);

    expect(await errorCode(updateProduct(database.db, { productId: created.id }))).toBe(
      "INVALID_INPUT",
    );
    expect(
      await errorCode(
        updateProduct(database.db, {
          productId: "99999999-9999-4999-8999-999999999999",
          name: "X",
        }),
      ),
    ).toBe("PRODUCT_NOT_FOUND");

    const clearedTags = await updateProduct(database.db, {
      productId: created.id,
      tagIds: [],
    });
    expect(clearedTags.tags).toEqual([]);
    const clearedCategory = await updateProduct(database.db, {
      productId: created.id,
      categoryId: null,
    });
    expect(clearedCategory.category).toBeNull();

    const archived = await archiveProduct(database.db, { productId: created.id, now: 3000 });
    expect(archived.category).toBeNull();
    expect(archived.tags).toEqual([]);
    expect(
      await errorCode(
        updateProduct(database.db, { productId: created.id, name: "Tarde" }),
      ),
    ).toBe("PRODUCT_ARCHIVED");
  });

  it("filters listings by category subtree, tag, uncategorized and search without duplicates", async () => {
    const database = await openDatabase();
    const root = await createCategory(database.db, { name: "Decoración", now: 1000 });
    const child = await createCategory(database.db, {
      name: "Globos",
      parentId: root.id,
      now: 1000,
    });
    const tag = await createTag(database.db, { name: "Oferta", now: 1000 });
    const otherTag = await createTag(database.db, { name: "Nuevo", now: 1000 });

    const first = await createProduct(database.db, {
      name: "Globo rojo",
      categoryId: child.id,
      tagIds: [tag.id, otherTag.id],
      variantAttributes: [{ name: "Color" }, { name: "Diseño" }],
      now: 1000,
    });
    const colorId = first.variantAttributes.find((entry) => entry.name === "Color")?.id;
    const designId = first.variantAttributes.find((entry) => entry.name === "Diseño")?.id;
    const firstFull = await createProduct(database.db, {
      name: "Globo con variantes",
      categoryId: child.id,
      tagIds: [tag.id],
      variantAttributes: [{ name: "Color" }, { name: "Diseño" }],
      variants: [
        { attributes: [{ attributeName: "Color", value: "rojo" }] },
        { attributes: [{ attributeName: "Diseño", value: "rojo" }] },
      ],
      now: 1500,
    });
    expect(colorId).toBeDefined();
    expect(designId).toBeDefined();
    const second = await createProduct(database.db, {
      name: "Globo azul",
      categoryId: child.id,
      tagIds: [tag.id],
      now: 2000,
    });
    const parentDirect = await createProduct(database.db, {
      name: "Inflador",
      categoryId: root.id,
      tagIds: [otherTag.id],
      now: 3000,
    });
    const uncategorized = await createProduct(database.db, {
      name: "Cinta roja",
      tagIds: [tag.id],
      now: 4000,
    });
    const archived = await createProduct(database.db, {
      name: "Globo viejo",
      categoryId: child.id,
      tagIds: [tag.id],
      now: 5000,
    });
    await archiveProduct(database.db, { productId: archived.id, now: 5500 });

    const ids = (products: Array<{ id: string }>) => products.map((product) => product.id);
    const subtree = await listCatalogForAdministration(database.db, { categoryId: root.id });
    expect(ids(subtree)).toEqual([first.id, firstFull.id, second.id, parentDirect.id]);
    expect(
      ids(
        await listCatalogForAdministration(database.db, {
          categoryId: root.id,
          includeArchived: true,
        }),
      ),
    ).toEqual([first.id, firstFull.id, second.id, parentDirect.id, archived.id]);

    const childOnly = await listCatalogForSales(database.db, { categoryId: child.id });
    expect(ids(childOnly)).toEqual([first.id, firstFull.id, second.id]);
    expect(childOnly[0]?.category).toEqual({
      id: child.id,
      name: "Globos",
      archivedAt: null,
      parent: { id: root.id, name: "Decoración", archivedAt: null },
    });

    const tagged = await listCatalogForAdministration(database.db, { tagId: tag.id });
    expect(ids(tagged)).toEqual([first.id, firstFull.id, second.id, uncategorized.id]);

    const combined = await listCatalogForAdministration(database.db, {
      tagId: tag.id,
      categoryId: root.id,
      query: "rojo",
    });
    expect(ids(combined)).toEqual([first.id, firstFull.id]);

    const singleResult = await listCatalogForAdministration(database.db, {
      tagId: tag.id,
      query: "rojo",
    });
    expect(ids(singleResult)).toEqual([first.id, firstFull.id]);

    const noCategory = await listCatalogForAdministration(database.db, { uncategorized: true });
    expect(ids(noCategory)).toEqual([uncategorized.id]);
    expect(
      ids(
        await listCatalogForAdministration(database.db, {
          uncategorized: true,
          includeArchived: true,
        }),
      ),
    ).toEqual([uncategorized.id]);

    const pageOne = await listCatalogForAdministration(database.db, {
      categoryId: root.id,
      limit: 2,
    });
    expect(ids(pageOne)).toEqual([first.id, firstFull.id]);
    const pageTwo = await listCatalogForAdministration(database.db, {
      categoryId: root.id,
      limit: 2,
      after: firstFull.id,
    });
    expect(ids(pageTwo)).toEqual([second.id, parentDirect.id]);

    const salesListing = await listCatalogForSales(database.db, { query: "azul" });
    expect(salesListing).toHaveLength(1);
    expect(salesListing[0]).toMatchObject({
      id: second.id,
      category: { id: child.id, parent: { id: root.id } },
      tags: [{ id: tag.id, name: "Oferta", archivedAt: null }],
    });
    expect(productTagsOf(await getProductForSales(database.db, first.id))).toEqual([
      { id: otherTag.id, name: "Nuevo", archivedAt: null },
      { id: tag.id, name: "Oferta", archivedAt: null },
    ]);
    expect((await getProductForAdministration(database.db, archived.id))?.category).toMatchObject({
      id: child.id,
      archivedAt: null,
    });
    expect((await listCatalogForAdministration(database.db, { query: "azul" }))[0]?.category)
      .toMatchObject({ id: child.id });
    expect(second.category).toMatchObject({ id: child.id });
  });
});

function productTagsOf(product: { tags: Array<{ id: string; name: string; archivedAt: number | null }> } | null) {
  return product?.tags ?? [];
}

describe("catalog classification schema and migration", () => {
  it("migrates existing product data into the classification schema matching a fresh database", async () => {
    const legacy = await createMigratedDatabaseFileThrough(
      "0003_flexible_variant_attributes",
      "classification-legacy-",
    );
    MEASURED_ARCHIVES.push(legacy);
    const legacyDb = new DatabaseSync(legacy.dbPath);
    try {
      legacyDb.exec("PRAGMA foreign_keys = ON");
      legacyDb
        .prepare(
          "INSERT INTO catalog_product (id, name, created_at, updated_at, archived_at) VALUES (?, ?, 1000, 1200, 1300)",
        )
        .run("11111111-1111-4111-8111-111111111111", "Globo histórico");
      legacyDb
        .prepare(
          "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '[]', 1000, 1000)",
        )
        .run("22222222-2222-4222-8222-222222222222", "11111111-1111-4111-8111-111111111111");
      legacyDb
        .prepare(
          "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Color', 'color', 0, 1000, 1000)",
        )
        .run("33333333-3333-4333-8333-333333333333", "11111111-1111-4111-8111-111111111111");
      legacyDb
        .prepare(
          "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, 'Rojo', 1000, 1000)",
        )
        .run(
          "22222222-2222-4222-8222-222222222222",
          "33333333-3333-4333-8333-333333333333",
        );
      legacyDb
        .prepare(
          "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at) VALUES (?, ?, 'closed_packaging', 100, 0, 500, 300, 1000, 1000)",
        )
        .run(
          "44444444-4444-4444-8444-444444444444",
          "22222222-2222-4222-8222-222222222222",
        );
    } finally {
      legacyDb.close();
    }

    const client = openStaffClient(legacy.dbPath);
    try {
      await migrateDatabase(client);
    } finally {
      client.close();
    }

    const fresh = await createMigratedDatabaseFile("classification-fresh-");
    MEASURED_ARCHIVES.push(fresh);
    const migratedDb = new DatabaseSync(legacy.dbPath);
    const freshDb = new DatabaseSync(fresh.dbPath);
    try {
      const catalogSchema = (database: DatabaseSync) =>
        database
          .prepare(
            "SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'catalog_%' AND sql IS NOT NULL ORDER BY type, name",
          )
          .all();
      expect(catalogSchema(migratedDb)).toEqual(catalogSchema(freshDb));
      expect(migratedDb.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
      expect(
        migratedDb
          .prepare(
            "SELECT id, name, category_id, created_at, updated_at, archived_at FROM catalog_product",
          )
          .all(),
      ).toEqual([
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Globo histórico",
          category_id: null,
          created_at: 1000,
          updated_at: 1200,
          archived_at: 1300,
        },
      ]);
      expect(
        migratedDb
          .prepare(
            "SELECT id, product_id, combination_key, created_at, updated_at, archived_at FROM catalog_variant",
          )
          .all(),
      ).toEqual([
        {
          id: "22222222-2222-4222-8222-222222222222",
          product_id: "11111111-1111-4111-8111-111111111111",
          combination_key: "[]",
          created_at: 1000,
          updated_at: 1000,
          archived_at: null,
        },
      ]);
      expect(
        migratedDb
          .prepare(
            "SELECT id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos FROM catalog_presentation",
          )
          .all(),
      ).toEqual([
        {
          id: "44444444-4444-4444-8444-444444444444",
          variant_id: "22222222-2222-4222-8222-222222222222",
          packaging_type: "closed_packaging",
          units_per_presentation: 100,
          sold_only_complete: 0,
          selling_price_centavos: 500,
          cost_centavos: 300,
        },
      ]);
      expect(migratedDb.prepare("SELECT COUNT(*) AS total FROM catalog_category").get()).toEqual({
        total: 0,
      });
      expect(migratedDb.prepare("SELECT COUNT(*) AS total FROM catalog_tag").get()).toEqual({
        total: 0,
      });
      expect(
        migratedDb.prepare("SELECT COUNT(*) AS total FROM catalog_product_tag").get(),
      ).toEqual({ total: 0 });
    } finally {
      migratedDb.close();
      freshDb.close();
    }
  });

  it("enforces classification uniqueness and reference constraints in the database", async () => {
    const database = await openDatabase();
    database.close();
    const db = new DatabaseSync(database.dbPath);
    try {
      db.exec("PRAGMA foreign_keys = ON");
      const run = (sql: string, ...values: Array<string | number | null>) =>
        db.prepare(sql).run(...values);
      run(
        "INSERT INTO catalog_category (id, name, normalized_name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, NULL, 0, 1000, 1000)",
        "11111111-1111-4111-8111-111111111111",
        "Globos",
        "globos",
      );
      expect(() =>
        run(
          "INSERT INTO catalog_category (id, name, normalized_name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, NULL, 0, 1000, 1000)",
          "22222222-2222-4222-8222-222222222222",
          "globos",
          "globos",
        ),
      ).toThrow();
      run(
        "INSERT INTO catalog_category (id, name, normalized_name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 1000, 1000)",
        "22222222-2222-4222-8222-222222222222",
        "globos",
        "globos",
        "11111111-1111-4111-8111-111111111111",
      );
      expect(() =>
        run(
          "INSERT INTO catalog_category (id, name, normalized_name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 1000, 1000)",
          "33333333-3333-4333-8333-333333333333",
          "Globos",
          "globos",
          "11111111-1111-4111-8111-111111111111",
        ),
      ).toThrow();
      expect(() =>
        run(
          "UPDATE catalog_category SET parent_id = id WHERE id = ?",
          "11111111-1111-4111-8111-111111111111",
        ),
      ).toThrow();

      run(
        "INSERT INTO catalog_tag (id, name, normalized_name, created_at, updated_at) VALUES (?, ?, ?, 1000, 1000)",
        "44444444-4444-4444-8444-444444444444",
        "Oferta",
        "oferta",
      );
      expect(() =>
        run(
          "INSERT INTO catalog_tag (id, name, normalized_name, created_at, updated_at) VALUES (?, ?, ?, 1000, 1000)",
          "55555555-5555-4555-8555-555555555555",
          "OFERTA",
          "oferta",
        ),
      ).toThrow();
      expect(() =>
        run(
          "INSERT INTO catalog_product (id, name, category_id, created_at, updated_at) VALUES (?, ?, ?, 1000, 1000)",
          "66666666-6666-4666-8666-666666666666",
          "Producto",
          "99999999-9999-4999-8999-999999999999",
        ),
      ).toThrow();
      run(
        "INSERT INTO catalog_product (id, name, category_id, created_at, updated_at) VALUES (?, ?, ?, 1000, 1000)",
        "66666666-6666-4666-8666-666666666666",
        "Producto",
        "11111111-1111-4111-8111-111111111111",
      );
      run(
        "INSERT INTO catalog_product_tag (product_id, tag_id, created_at, updated_at) VALUES (?, ?, 1000, 1000)",
        "66666666-6666-4666-8666-666666666666",
        "44444444-4444-4444-8444-444444444444",
      );
      expect(() =>
        run(
          "INSERT INTO catalog_product_tag (product_id, tag_id, created_at, updated_at) VALUES (?, ?, 1000, 1000)",
          "66666666-6666-4666-8666-666666666666",
          "44444444-4444-4444-8444-444444444444",
        ),
      ).toThrow();
      expect(() =>
        run("DELETE FROM catalog_tag WHERE id = ?", "44444444-4444-4444-8444-444444444444"),
      ).toThrow();
      expect(() =>
        run(
          "DELETE FROM catalog_category WHERE id = ?",
          "11111111-1111-4111-8111-111111111111",
        ),
      ).toThrow();
    } finally {
      db.close();
    }
  });
});
