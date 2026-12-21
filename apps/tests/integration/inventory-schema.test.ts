import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTableConfig } from "../../../packages/db/node_modules/drizzle-orm/sqlite-core/index.js";
import { catalogPresentation } from "../../../packages/db/src/catalog/schema";
import {
  inventoryMovementIdempotency,
  inventoryStockMovement,
} from "../../../packages/db/src/inventory/schema";

const CATALOG_SQL = readFileSync(
  new URL("../../../packages/db/src/catalog/001-catalog.sql", import.meta.url),
  "utf8",
);
const INVENTORY_SQL = readFileSync(
  new URL("../../../packages/db/src/inventory/001-inventory.sql", import.meta.url),
  "utf8",
);
const INVENTORY_IDEMPOTENCY_SQL = readFileSync(
  new URL("../../../packages/db/src/inventory/002-movement-idempotency.sql", import.meta.url),
  "utf8",
);
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const PRESENTATION_ID = "33333333-3333-4333-8333-333333333333";
const MOVEMENT_ID = "44444444-4444-4444-8444-444444444444";

type SqlValue = string | number | null;

function createDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(CATALOG_SQL);
  db.exec(INVENTORY_SQL);
  db.exec(INVENTORY_IDEMPOTENCY_SQL);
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

function insertPresentation(db: DatabaseSync): void {
  run(db, "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'Globo', 1000, 1000)", PRODUCT_ID);
  run(
    db,
    "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, '#5', 'plateado', NULL, NULL, 1000, 1000)",
    VARIANT_ID,
    PRODUCT_ID,
  );
  run(
    db,
    "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at) VALUES (?, ?, 'closed_packaging', 100, 0, 1000, 1000)",
    PRESENTATION_ID,
    VARIANT_ID,
  );
}

function insertMovement(
  db: DatabaseSync,
  values: {
    id?: string;
    presentationId?: string;
    kind?: string;
    direction?: string | null;
    quantity?: number | string;
    reason?: string | null;
    actorId?: string | null;
    createdAt?: number;
  } = {},
): void {
  run(
    db,
    "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    values.id ?? MOVEMENT_ID,
    values.presentationId ?? PRESENTATION_ID,
    values.kind ?? "receipt",
    values.direction === undefined ? null : values.direction,
    values.quantity === undefined ? 10 : values.quantity,
    values.reason === undefined ? null : values.reason,
    values.actorId === undefined ? null : values.actorId,
    values.createdAt === undefined ? 2000 : values.createdAt,
  );
}

describe("inventory development schema migration", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it("applies after the catalog migration, reapplies safely and preserves rows", () => {
    insertPresentation(db);
    insertMovement(db);
    const before = rows(db, "SELECT * FROM inventory_stock_movement ORDER BY id");

    db.exec(INVENTORY_SQL);
    db.exec(INVENTORY_IDEMPOTENCY_SQL);

    expect(rows(db, "SELECT * FROM inventory_stock_movement ORDER BY id")).toEqual(before);
    expect(rows(db, "SELECT id FROM catalog_presentation").map((row) => String(row.id))).toEqual([
      PRESENTATION_ID,
    ]);
    expect(
      rows(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'inventory_%' ORDER BY name",
      ).map((row) => String(row.name)),
    ).toEqual(["inventory_movement_idempotency", "inventory_stock_movement"]);
  });

  it("keeps the Drizzle tables aligned with SQL columns, primary keys, references and indexes", () => {
    for (const table of [inventoryStockMovement, inventoryMovementIdempotency]) {
      const definition = getTableConfig(table);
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
        columns.filter((row) => Number(row.pk) > 0).map((row) => String(row.name)),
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

    expect(
      rows(db, `PRAGMA foreign_key_list(${getTableConfig(inventoryStockMovement).name})`).map(
        (row) => String(row.table),
      ),
    ).toEqual([getTableConfig(catalogPresentation).name]);
    expect(
      rows(db, `PRAGMA foreign_key_list(${getTableConfig(inventoryMovementIdempotency).name})`).map(
        (row) => String(row.table),
      ),
    ).toEqual([getTableConfig(inventoryStockMovement).name]);
  });

  it("enforces movement checks and restrictive catalog references", () => {
    insertPresentation(db);

    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES ('', ?, 'receipt', NULL, 1, NULL, NULL, 1000)", PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'sale', NULL, 1, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 0, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, -1, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 1.5, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 9007199254740992, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', 'increase', 1, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'adjustment', NULL, 1, 'merma', NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'adjustment', 'up', 1, 'merma', NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'adjustment', 'decrease', 1, NULL, NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'adjustment', 'decrease', 1, '   ', NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'adjustment', 'decrease', 1, ' merma', NULL, 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 1, NULL, '  ', 1000)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 1, NULL, NULL, -1)", MOVEMENT_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, 'receipt', NULL, 1, NULL, NULL, 1000)", MOVEMENT_ID, "99999999-9999-4999-8999-999999999999");

    insertMovement(db, { kind: "receipt", quantity: 10 });
    insertMovement(db, {
      id: "55555555-5555-4555-8555-555555555555",
      kind: "adjustment",
      direction: "decrease",
      quantity: 2,
      reason: "merma",
      actorId: "user-1",
      createdAt: 3000,
    });
    insertMovement(db, {
      id: "66666666-6666-4666-8666-666666666666",
      kind: "reservation",
      quantity: 3,
      createdAt: 4000,
    });
    insertMovement(db, {
      id: "77777777-7777-4777-8777-777777777777",
      kind: "reservation_release",
      quantity: 1,
      createdAt: 5000,
    });

    reject(db, "DELETE FROM catalog_presentation WHERE id = ?", PRESENTATION_ID);
    reject(db, "DELETE FROM catalog_variant WHERE id = ?", VARIANT_ID);
    reject(db, "DELETE FROM catalog_product WHERE id = ?", PRODUCT_ID);
  });

  it("enforces idempotency keys and restrictive movement references", () => {
    insertPresentation(db);
    insertMovement(db, { id: MOVEMENT_ID });
    run(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      MOVEMENT_ID,
    );

    const otherMovementId = "55555555-5555-4555-8555-555555555555";
    insertMovement(db, { id: otherMovementId, quantity: 2 });
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      otherMovementId,
    );
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      MOVEMENT_ID,
    );
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "",
      otherMovementId,
    );
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "not-a-uuid",
      otherMovementId,
    );
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
      otherMovementId,
    );
    reject(
      db,
      "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "99999999-9999-4999-8999-999999999999",
    );
    reject(db, "DELETE FROM inventory_stock_movement WHERE id = ?", MOVEMENT_ID);
  });
});
