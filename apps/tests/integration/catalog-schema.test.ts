import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTableConfig } from "../../../packages/db/node_modules/drizzle-orm/sqlite-core/index.js";
import {
  catalogPresentation,
  catalogProduct,
  catalogVariant,
} from "../../../packages/db/src/catalog/schema";

const MIGRATION_SQL = readFileSync(
  new URL("../../../packages/db/src/catalog/001-catalog.sql", import.meta.url),
  "utf8",
);
const ARCHIVE_SQL = readFileSync(
  new URL("../../../packages/db/src/catalog/002-catalog-archive.sql", import.meta.url),
  "utf8",
);
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const VARIANT_ID = "33333333-3333-4333-8333-333333333333";

type SqlValue = string | number | null;

function createDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(MIGRATION_SQL);
  db.exec(ARCHIVE_SQL);
  return db;
}

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
}

function rows(db: DatabaseSync, sql: string): Record<string, unknown>[] {
  return db.prepare(sql).all();
}

function insertProduct(db: DatabaseSync, id = PRODUCT_ID, name = "Globo plateado"): void {
  run(
    db,
    "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, ?, 1000, 1000)",
    id,
    name,
  );
}

function insertVariant(
  db: DatabaseSync,
  values: {
    id?: string;
    productId?: string;
    size?: string | null;
    color?: string | null;
    design?: string | null;
    material?: string | null;
  } = {},
): void {
  run(
    db,
    "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1000, 1000)",
    values.id ?? VARIANT_ID,
    values.productId ?? PRODUCT_ID,
    values.size === undefined ? "#5" : values.size,
    values.color === undefined ? "plateado" : values.color,
    values.design === undefined ? null : values.design,
    values.material === undefined ? null : values.material,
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

  beforeEach(() => {
    db = createDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it("reapplies safely and preserves catalog rows", () => {
    insertProduct(db);
    const before = rows(db, "SELECT * FROM catalog_product ORDER BY id");

    db.exec(MIGRATION_SQL);

    expect(rows(db, "SELECT * FROM catalog_product ORDER BY id")).toEqual(before);
    expect(
      rows(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'catalog_%' ORDER BY name",
      ).map((row) => String(row.name)),
    ).toEqual(["catalog_presentation", "catalog_product", "catalog_variant"]);
  });

  it("adds nullable archive timestamps to existing rows and validates them", () => {
    const archiveDb = new DatabaseSync(":memory:");
    archiveDb.exec("PRAGMA foreign_keys = ON");
    archiveDb.exec(MIGRATION_SQL);
    insertProduct(archiveDb);
    insertVariant(archiveDb);
    insertPresentation(archiveDb);
    const productBefore = rows(archiveDb, "SELECT id, name, created_at, updated_at FROM catalog_product");
    const variantBefore = rows(archiveDb, "SELECT id, product_id, size, created_at, updated_at FROM catalog_variant");
    const presentationBefore = rows(
      archiveDb,
      "SELECT id, variant_id, packaging_type, units_per_presentation, created_at, updated_at FROM catalog_presentation",
    );

    archiveDb.exec(ARCHIVE_SQL);

    expect(
      rows(archiveDb, "SELECT id, name, created_at, updated_at FROM catalog_product"),
    ).toEqual(productBefore);
    expect(
      rows(archiveDb, "SELECT id, product_id, size, created_at, updated_at FROM catalog_variant"),
    ).toEqual(variantBefore);
    expect(
      rows(
        archiveDb,
        "SELECT id, variant_id, packaging_type, units_per_presentation, created_at, updated_at FROM catalog_presentation",
      ),
    ).toEqual(presentationBefore);
    for (const table of ["catalog_product", "catalog_variant", "catalog_presentation"]) {
      expect(rows(archiveDb, `SELECT archived_at FROM ${table}`)).toEqual([{ archived_at: null }]);
      reject(archiveDb, `UPDATE ${table} SET archived_at = -1`);
      reject(archiveDb, `UPDATE ${table} SET archived_at = 'soon'`);
      reject(archiveDb, `UPDATE ${table} SET archived_at = 1.5`);
      run(archiveDb, `UPDATE ${table} SET archived_at = 2000`);
      expect(rows(archiveDb, `SELECT archived_at FROM ${table}`)).toEqual([{ archived_at: 2000 }]);
    }
    archiveDb.close();
  });

  it("keeps Drizzle tables aligned with SQL columns, primary keys, references and indexes", () => {
    const definitions = [catalogProduct, catalogVariant, catalogPresentation].map((table) =>
      getTableConfig(table),
    );

    for (const definition of definitions) {
      const columns = rows(db, `PRAGMA table_info(${definition.name})`);
      expect(
        columns.map((row) => [
          String(row.name),
          String(row.type),
          Number(row.notnull) === 1,
          Number(row.pk) > 0,
        ]),
      ).toEqual(
        definition.columns.map((column) => [
          column.name,
          column.dataType === "string" ? "TEXT" : "INTEGER",
          column.notNull,
          column.primary,
        ]),
      );
      expect(
        columns
          .filter((row) => Number(row.pk) > 0)
          .map((row) => String(row.name)),
      ).toEqual(definition.columns.filter((column) => column.primary).map((column) => column.name));

      const actualForeignKeys = rows(db, `PRAGMA foreign_key_list(${definition.name})`)
        .map((row) => [
          String(row.from),
          String(row.table),
          String(row.to),
          String(row.on_delete),
          String(row.on_update),
        ])
        .sort();
      const expectedForeignKeys = definition.foreignKeys
        .map((foreignKey) => {
          const reference = foreignKey.reference();
          return [
            reference.columns[0]?.name ?? "",
            getTableConfig(reference.foreignTable).name,
            reference.foreignColumns[0]?.name ?? "",
            (foreignKey.onDelete ?? "no action").toUpperCase(),
            (foreignKey.onUpdate ?? "no action").toUpperCase(),
          ];
        })
        .sort();
      expect(actualForeignKeys).toEqual(expectedForeignKeys);

      expect(
        rows(db, `PRAGMA index_list(${definition.name})`)
          .filter((row) => String(row.name).endsWith("_idx"))
          .map((row) => [String(row.name), Number(row.unique) === 1])
          .sort(),
      ).toEqual(
        definition.indexes.map((index) => [index.config.name, index.config.unique] as const).sort(),
      );
      for (const index of definition.indexes) {
        const simpleColumns = index.config.columns.filter((column) => "name" in column);
        if (simpleColumns.length === index.config.columns.length) {
          expect(
            rows(db, `PRAGMA index_info(${index.config.name})`).map((row) => String(row.name)),
          ).toEqual(simpleColumns.map((column) => column.name));
        }
      }
      expect(definition.checks.length).toBeGreaterThan(0);
    }
  });

  it("enforces checks, unique combinations and restrictive references", () => {
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES ('', 'X', 0, 0)");
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, '   ', 0, 0)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'X', -1, 0)", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'X', 1000, 999)", PRODUCT_ID);
    insertProduct(db);
    insertProduct(db, OTHER_PRODUCT_ID, "Inflador");

    reject(db, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, NULL, NULL, NULL, NULL, 1000, 1000)", VARIANT_ID, "99999999-9999-4999-8999-999999999999");
    insertVariant(db);
    insertPresentation(db);
    reject(db, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, '#5', 'plateado', NULL, NULL, 1000, 1000)", "55555555-5555-4555-8555-555555555555", PRODUCT_ID);
    insertVariant(db, { id: "55555555-5555-4555-8555-555555555555", productId: OTHER_PRODUCT_ID });
    reject(db, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, ' ', NULL, NULL, NULL, 1000, 1000)", "66666666-6666-4666-8666-666666666666", PRODUCT_ID);
    reject(db, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, ' azul', NULL, NULL, NULL, 1000, 1000)", "66666666-6666-4666-8666-666666666666", PRODUCT_ID);
    insertVariant(db, { id: "66666666-6666-4666-8666-666666666666", productId: PRODUCT_ID, size: null, color: null });
    reject(db, "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, NULL, NULL, NULL, NULL, 1000, 1000)", "77777777-7777-4777-8777-777777777777", PRODUCT_ID);

    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 0, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', -1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1.5, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'open_box', 1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 2, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, -1, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, cost_centavos, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, -1, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'loose_units', 1, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", "99999999-9999-4999-8999-999999999999");
    reject(db, "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'closed_packaging', 100, 0, 1000, 1000)", "88888888-8888-4888-8888-888888888888", VARIANT_ID);
    insertPresentation(db, { id: "88888888-8888-4888-8888-888888888888", packaging: "loose_units", units: 1, soldOnly: 1, sellingPrice: 0, cost: 0 });

    insertVariant(db, { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", productId: OTHER_PRODUCT_ID, size: "único", color: null, design: null, material: null });
    insertPresentation(db, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", variantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", packaging: "closed_packaging", units: 1, soldOnly: 1 });
    reject(db, "DELETE FROM catalog_product WHERE id = ?", PRODUCT_ID);
    reject(db, "DELETE FROM catalog_variant WHERE id = ?", VARIANT_ID);
  });
});
