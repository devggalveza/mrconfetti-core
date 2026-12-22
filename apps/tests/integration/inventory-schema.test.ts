import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createMigratedDatabaseFile,
  type MigratedDatabaseFile,
} from "./helpers/migrations";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const PRESENTATION_ID = "33333333-3333-4333-8333-333333333333";
const MOVEMENT_ID = "44444444-4444-4444-8444-444444444444";

type SqlValue = string | number | null;

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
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
  let databaseFile: MigratedDatabaseFile;

  beforeEach(async () => {
    databaseFile = await createMigratedDatabaseFile("inventory-schema-");
    db = new DatabaseSync(databaseFile.dbPath);
    db.exec("PRAGMA foreign_keys = ON");
  });

  afterEach(async () => {
    db.close();
    await databaseFile.dispose();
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
