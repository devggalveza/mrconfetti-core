import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createMigratedDatabaseFile,
  createMigratedDatabaseFileThrough,
  migrateDatabase,
  type MigratedDatabaseFile,
} from "./helpers/migrations";
import { openStaffClient } from "./helpers/staff";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const VARIANT_ID = "33333333-3333-4333-8333-333333333333";
const ATTRIBUTE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ATTRIBUTE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type SqlValue = string | number | null;

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
}

function rows(db: DatabaseSync, sql: string, ...values: SqlValue[]): Record<string, unknown>[] {
  return db.prepare(sql).all(...values);
}

function insertProduct(db: DatabaseSync, id = PRODUCT_ID, name = "Globo plateado"): void {
  run(
    db,
    "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, ?, 1000, 1000)",
    id,
    name,
  );
}

function insertAttribute(
  db: DatabaseSync,
  values: {
    id?: string;
    productId?: string;
    name?: string;
    normalizedName?: string;
    position?: SqlValue;
    createdAt?: SqlValue;
    updatedAt?: SqlValue;
  } = {},
): void {
  run(
    db,
    "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    values.id ?? ATTRIBUTE_ID,
    values.productId ?? PRODUCT_ID,
    values.name ?? "Talla",
    values.normalizedName ?? "talla",
    values.position ?? 0,
    values.createdAt ?? 1000,
    values.updatedAt ?? 1000,
  );
}

function insertVariant(
  db: DatabaseSync,
  values: {
    id?: string;
    productId?: string;
    combinationKey?: SqlValue;
  } = {},
): void {
  run(
    db,
    "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, ?, 1000, 1000)",
    values.id ?? VARIANT_ID,
    values.productId ?? PRODUCT_ID,
    values.combinationKey === undefined ? "[]" : values.combinationKey,
  );
}

function insertValue(
  db: DatabaseSync,
  values: {
    variantId?: string;
    attributeId?: string;
    value?: string;
    createdAt?: SqlValue;
    updatedAt?: SqlValue;
  } = {},
): void {
  run(
    db,
    "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    values.variantId ?? VARIANT_ID,
    values.attributeId ?? ATTRIBUTE_ID,
    values.value ?? "#5",
    values.createdAt ?? 1000,
    values.updatedAt ?? 1000,
  );
}

function insertPresentation(
  db: DatabaseSync,
  values: {
    id?: string;
    variantId?: string;
    packaging?: string;
    units?: number;
    soldOnly?: number;
    sellingPrice?: number | null;
    cost?: number | null;
  } = {},
): void {
  run(
    db,
    "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, 1000)",
    values.id ?? "44444444-4444-4444-8444-444444444444",
    values.variantId ?? VARIANT_ID,
    values.packaging ?? "closed_packaging",
    values.units ?? 100,
    values.soldOnly ?? 0,
    values.sellingPrice === undefined ? null : values.sellingPrice,
    values.cost === undefined ? null : values.cost,
  );
}

describe("catalog development schema migration", () => {
  let db: DatabaseSync;
  let databaseFile: MigratedDatabaseFile;

  beforeEach(async () => {
    databaseFile = await createMigratedDatabaseFile("catalog-schema-");
    db = new DatabaseSync(databaseFile.dbPath);
    db.exec("PRAGMA foreign_keys = ON");
  });

  afterEach(async () => {
    db.close();
    await databaseFile.dispose();
  });

  it("enforces nullable archive timestamp checks", () => {
    insertProduct(db);
    insertAttribute(db);
    insertVariant(db);
    insertPresentation(db);
    for (const table of ["catalog_product", "catalog_variant", "catalog_presentation"]) {
      expect(rows(db, `SELECT archived_at FROM ${table}`)).toEqual([{ archived_at: null }]);
      reject(db, `UPDATE ${table} SET archived_at = -1`);
      reject(db, `UPDATE ${table} SET archived_at = 'soon'`);
      reject(db, `UPDATE ${table} SET archived_at = 1.5`);
      run(db, `UPDATE ${table} SET archived_at = 2000`);
      expect(rows(db, `SELECT archived_at FROM ${table}`)).toEqual([{ archived_at: 2000 }]);
    }
  });

  it("enforces flexible attribute, value, variant, presentation and reference checks", () => {
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES ('', 'X', 0, 0)");
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, '   ', 0, 0)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'X', -1, 0)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'X', 1000, 999)", PRODUCT_ID);
    insertProduct(db);
    insertProduct(db, OTHER_PRODUCT_ID, "Inflador");

    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES ('', ?, 'Talla', 'talla', 0, 1000, 1000)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'talla', 0, 1000, 1000)", ATTRIBUTE_ID, "99999999-9999-4999-8999-999999999999");
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, '   ', 'talla', 0, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, ' Talla', 'talla', 0, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', ' ', 0, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', ' Talla ', 0, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'Talla', 0, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'talla', -1, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'talla', 1.5, 1000, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'talla', 0, -1, 1000)", ATTRIBUTE_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'Talla', 'talla', 0, 1000, 999)", ATTRIBUTE_ID, PRODUCT_ID);
    insertAttribute(db);
    reject(db, "INSERT INTO catalog_variant_attribute (id, product_id, name, normalized_name, position, created_at, updated_at) VALUES (?, ?, 'TALLA', 'talla', 1, 1000, 1000)", OTHER_ATTRIBUTE_ID, PRODUCT_ID);
    insertAttribute(db, {
      id: OTHER_ATTRIBUTE_ID,
      productId: OTHER_PRODUCT_ID,
      name: "Talla"
    });
    insertAttribute(db, { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", productId: PRODUCT_ID, name: "Color", normalizedName: "color", position: 1 });

    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '[]', 1000, 1000)", VARIANT_ID, "99999999-9999-4999-8999-999999999999");
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, NULL, 1000, 1000)", VARIANT_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '', 1000, 1000)", VARIANT_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '{}', 1000, 1000)", VARIANT_ID, PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES ('', ?, '[]', 1000, 1000)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '[]', -1, 1000)", VARIANT_ID, PRODUCT_ID);
    insertVariant(db);
    reject(db, "INSERT INTO catalog_variant (id, product_id, combination_key, created_at, updated_at) VALUES (?, ?, '[]', 1000, 1000)", "55555555-5555-4555-8555-555555555555", PRODUCT_ID);
    insertVariant(db, {
      id: "55555555-5555-4555-8555-555555555555",
      productId: OTHER_PRODUCT_ID,
      combinationKey: "[]",
    });
    insertVariant(db, {
      id: "66666666-6666-4666-8666-666666666666",
      productId: PRODUCT_ID,
      combinationKey: "[[\"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\",\"#5\"]]",
    });

    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '#5', 1000, 1000)", "99999999-9999-4999-8999-999999999999", ATTRIBUTE_ID);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '#5', 1000, 1000)", VARIANT_ID, "99999999-9999-4999-8999-999999999999");
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '', 1000, 1000)", VARIANT_ID, ATTRIBUTE_ID);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '   ', 1000, 1000)", VARIANT_ID, ATTRIBUTE_ID);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, ' #5', 1000, 1000)", VARIANT_ID, ATTRIBUTE_ID);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '#5', 1.5, 1000)", VARIANT_ID, ATTRIBUTE_ID);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '#5', 1000, 999)", VARIANT_ID, ATTRIBUTE_ID);
    insertValue(db);
    reject(db, "INSERT INTO catalog_variant_attribute_value (variant_id, attribute_id, value, created_at, updated_at) VALUES (?, ?, '#7', 1000, 1000)", VARIANT_ID, ATTRIBUTE_ID);
    insertValue(db, {
      variantId: "66666666-6666-4666-8666-666666666666",
      attributeId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      value: "plateado",
    });

    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 0, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', -1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1.5, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'open_box', 1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 2, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, -1, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, cost_centavos, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, -1, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", "99999999-9999-4999-8999-999999999999");
    insertPresentation(db);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'closed_packaging', 100, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    insertPresentation(db, {
      id: "88888888-8888-4888-8888-888888888888",
      packaging: "loose_units",
      units: 1,
      soldOnly: 1,
      sellingPrice: 0,
      cost: 0,
    });

    reject(db, "DELETE FROM catalog_variant_attribute WHERE id = ?", ATTRIBUTE_ID);
    reject(db, "DELETE FROM catalog_variant WHERE id = ?", VARIANT_ID);
    reject(db, "DELETE FROM catalog_product WHERE id = ?", PRODUCT_ID);
  });
});

describe("flexible variant attributes migration backfill", () => {
  const firstProduct = "11111111-1111-4111-8111-111111111111";
  const secondProduct = "22222222-2222-4222-8222-222222222222";
  const firstVariant = "33333333-3333-4333-8333-333333333333";
  const secondVariant = "44444444-4444-4444-8444-444444444444";
  const thirdVariant = "55555555-5555-4555-8555-555555555555";
  const presentation = "66666666-6666-4666-8666-666666666666";

  it("converts fixed fields into per-product attributes and matches the fresh schema", async () => {
    const legacy = await createMigratedDatabaseFileThrough("0002_orders", "catalog-backfill-");
    try {
      const legacyDb = new DatabaseSync(legacy.dbPath);
      try {
        legacyDb.exec("PRAGMA foreign_keys = ON");
        run(legacyDb, "INSERT INTO catalog_product (id, name, created_at, updated_at, archived_at) VALUES (?, 'Globo', 1000, 1700, 1600)", firstProduct);
        run(legacyDb, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'Inflador', 2000, 2000)", secondProduct);
        run(legacyDb, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at, archived_at) VALUES (?, ?, '#5', 'Rojo', 'Liso', 'Látex', 1100, 1400, 1450)", firstVariant, firstProduct);
        run(legacyDb, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, '#5', NULL, 'Estampado', NULL, 1200, 1200)", secondVariant, firstProduct);
        run(legacyDb, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, NULL, NULL, NULL, NULL, 2100, 2100)", thirdVariant, secondProduct);
        run(legacyDb, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at, archived_at) VALUES (?, ?, 'closed_packaging', 100, 0, 500, 300, 1300, 1350, 1350)", presentation, firstVariant);
      } finally {
        legacyDb.close();
      }

      const client = openStaffClient(legacy.dbPath);
      try {
        await migrateDatabase(client);
      } finally {
        client.close();
      }

      const fresh = await createMigratedDatabaseFile("catalog-schema-fresh-");
      const migratedDb = new DatabaseSync(legacy.dbPath);
      const freshDb = new DatabaseSync(fresh.dbPath);
      try {
        migratedDb.exec("PRAGMA foreign_keys = ON");
        const catalogSchema = (database: DatabaseSync) =>
          database
            .prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'catalog_%' AND sql IS NOT NULL ORDER BY type, name")
            .all();
        expect(catalogSchema(migratedDb)).toEqual(catalogSchema(freshDb));
        expect(rows(migratedDb, "PRAGMA foreign_key_check")).toEqual([]);
        const variantColumns = rows(migratedDb, "PRAGMA table_info(catalog_variant)").map((row) =>
          String(row.name),
        );
        expect(variantColumns).toEqual([
          "id",
          "product_id",
          "combination_key",
          "created_at",
          "updated_at",
          "archived_at",
        ]);

        const attributes = rows(
          migratedDb,
          "SELECT id, product_id, name, normalized_name, position, created_at, updated_at FROM catalog_variant_attribute ORDER BY product_id, position",
        );
        expect(attributes).toHaveLength(8);
        for (const productId of [firstProduct, secondProduct]) {
          const productAttributes = attributes.filter((row) => row.product_id === productId);
          expect(productAttributes.map((row) => [row.position, row.name, row.normalized_name])).toEqual([
            [0, "Talla", "talla"],
            [1, "Color", "color"],
            [2, "Diseño", "diseno"],
            [3, "Material", "material"],
          ]);
          expect(productAttributes.every((row) => row.created_at === (productId === firstProduct ? 1000 : 2000))).toBe(true);
          expect(productAttributes.every((row) => row.updated_at === (productId === firstProduct ? 1700 : 2000))).toBe(true);
          expect(
            productAttributes.every((row) =>
              /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(
                String(row.id),
              ),
            ),
          ).toBe(true);
        }
        expect(new Set(attributes.map((row) => String(row.id))).size).toBe(8);

        const firstAttributes = attributes.filter((row) => row.product_id === firstProduct);
        const values = rows(
          migratedDb,
          "SELECT v.variant_id, a.name, v.value, v.created_at, v.updated_at FROM catalog_variant_attribute_value v INNER JOIN catalog_variant_attribute a ON a.id = v.attribute_id ORDER BY v.variant_id, a.position",
        );
        expect(
          values
            .filter((row) => row.variant_id === firstVariant)
            .map((row) => [row.name, row.value, row.created_at, row.updated_at]),
        ).toEqual([
          ["Talla", "#5", 1100, 1400],
          ["Color", "Rojo", 1100, 1400],
          ["Diseño", "Liso", 1100, 1400],
          ["Material", "Látex", 1100, 1400],
        ]);
        expect(
          values
            .filter((row) => row.variant_id === secondVariant)
            .map((row) => [row.name, row.value]),
        ).toEqual([
          ["Talla", "#5"],
          ["Diseño", "Estampado"],
        ]);
        expect(values.filter((row) => row.variant_id === thirdVariant)).toEqual([]);

        const firstValues: Record<string, string> = {
          Talla: "#5",
          Color: "Rojo",
          Diseño: "Liso",
          Material: "Látex",
        };
        const variantRows = rows(
          migratedDb,
          "SELECT id, product_id, combination_key, created_at, updated_at, archived_at FROM catalog_variant ORDER BY created_at",
        );
        expect(variantRows).toEqual([
          {
            id: firstVariant,
            product_id: firstProduct,
            combination_key: JSON.stringify(
              firstAttributes
                .map((row): [unknown, string] => [row.id, firstValues[String(row.name)] as string])
                .sort((first, second) =>
                  String(first[0]) < String(second[0]) ? -1 : String(first[0]) > String(second[0]) ? 1 : 0,
                ),
            ),
            created_at: 1100,
            updated_at: 1400,
            archived_at: 1450,
          },
          {
            id: secondVariant,
            product_id: firstProduct,
            combination_key: JSON.stringify(
              firstAttributes
                .filter((row) => row.name === "Talla" || row.name === "Diseño")
                .map((row): [unknown, string] => [row.id, row.name === "Talla" ? "#5" : "Estampado"])
                .sort((first, second) =>
                  String(first[0]) < String(second[0]) ? -1 : String(first[0]) > String(second[0]) ? 1 : 0,
                ),
            ),
            created_at: 1200,
            updated_at: 1200,
            archived_at: null,
          },
          {
            id: thirdVariant,
            product_id: secondProduct,
            combination_key: "[]",
            created_at: 2100,
            updated_at: 2100,
            archived_at: null,
          },
        ]);
        expect(
          rows(
            migratedDb,
            "SELECT id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at, archived_at FROM catalog_presentation",
          ),
        ).toEqual([
          {
            id: presentation,
            variant_id: firstVariant,
            packaging_type: "closed_packaging",
            units_per_presentation: 100,
            sold_only_complete: 0,
            selling_price_centavos: 500,
            cost_centavos: 300,
            created_at: 1300,
            updated_at: 1350,
            archived_at: 1350,
          },
        ]);
        const variantSql = String(
          rows(migratedDb, "SELECT sql FROM sqlite_master WHERE name = 'catalog_variant'")[0]?.sql,
        );
        expect(variantSql).not.toContain("size");
        expect(variantSql).not.toContain("catalog_variant_attributes_check");
        expect(variantSql).toContain("catalog_variant_combination_key_check");
      } finally {
        migratedDb.close();
        freshDb.close();
        await fresh.dispose();
      }
    } finally {
      await legacy.dispose();
    }
  });
});
