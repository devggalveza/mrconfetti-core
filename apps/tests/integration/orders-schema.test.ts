import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createMigratedDatabaseFile,
  type MigratedDatabaseFile,
} from "./helpers/migrations";

const ORDER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const PRESENTATION_ID = "33333333-3333-4333-8333-333333333333";
const IDEMPOTENCY_KEY = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

type SqlValue = string | number | null;

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
}

function insertCatalog(db: DatabaseSync): void {
  run(
    db,
    "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, 'Globo', 1000, 1000)",
    PRODUCT_ID,
  );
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

function insertOrder(
  db: DatabaseSync,
  values: {
    id?: string;
    status?: string;
    customerId?: string | null;
    customerAddressId?: string | null;
    customerPhone?: string | null;
    taxIdType?: string;
    taxId?: string | null;
    expiresAt?: number | null;
    remainingMs?: number | null;
    createdAt?: number;
  } = {},
): void {
  const createdAt = values.createdAt ?? 5000;
  run(
    db,
    `INSERT INTO sales_order (
      id, status, customer_id, customer_address_id, customer_name, customer_phone,
      customer_tax_id_type, customer_tax_id, address_line, address_municipio,
      address_departamento, address_reference, total_centavos, expires_at,
      remaining_ms, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'Carlos', ?, ?, ?, 'Zona 1', NULL, NULL, NULL, 500, ?, ?, ?, ?)`,
    values.id ?? ORDER_ID,
    values.status ?? "awaiting_payment",
    values.customerId ?? null,
    values.customerAddressId ?? null,
    values.customerPhone === undefined ? "3333-4444" : values.customerPhone,
    values.taxIdType ?? "consumidor_final",
    values.taxId ?? null,
    values.expiresAt === undefined ? createdAt + 1000 : values.expiresAt,
    values.remainingMs === undefined ? null : values.remainingMs,
    createdAt,
    createdAt,
  );
}

function insertLine(
  db: DatabaseSync,
  values: {
    id?: string;
    orderId?: string;
    presentationId?: string;
    position?: number;
    quantity?: number | string;
    unitPrice?: number;
    lineTotal?: number;
  } = {},
): void {
  run(
    db,
    "INSERT INTO sales_order_line (id, order_id, presentation_id, position, quantity, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, ?, ?, ?, ?)",
    values.id ?? OTHER_ID,
    values.orderId ?? ORDER_ID,
    values.presentationId ?? PRESENTATION_ID,
    values.position ?? 1,
    values.quantity ?? 2,
    values.unitPrice ?? 500,
    values.lineTotal ?? 1000,
  );
}

describe("orders development schema", () => {
  let db: DatabaseSync;
  let databaseFile: MigratedDatabaseFile;

  beforeEach(async () => {
    databaseFile = await createMigratedDatabaseFile("orders-schema-");
    db = new DatabaseSync(databaseFile.dbPath);
    db.exec("PRAGMA foreign_keys = ON");
    insertCatalog(db);
    insertOrder(db);
  });

  afterEach(async () => {
    db.close();
    await databaseFile.dispose();
  });

  it("ties deadline and remaining time checks to the order state", () => {
    reject(db, "UPDATE sales_order SET status = 'payment_review', expires_at = NULL, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'payment_review', expires_at = NULL, remaining_ms = 0 WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'payment_review', expires_at = NULL, remaining_ms = -1 WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'payment_review', expires_at = NULL, remaining_ms = 9007199254740992 WHERE id = ?", ORDER_ID);
    run(db, "UPDATE sales_order SET status = 'payment_review', expires_at = NULL, remaining_ms = 5000 WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'confirmed' WHERE id = ?", ORDER_ID);
    run(db, "UPDATE sales_order SET status = 'confirmed', expires_at = NULL, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'awaiting_payment' WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'awaiting_payment', expires_at = 5000, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'awaiting_payment', expires_at = 5001, remaining_ms = 10 WHERE id = ?", ORDER_ID);
    run(db, "UPDATE sales_order SET status = 'awaiting_payment', expires_at = 5001, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'cancelled', expires_at = 5001, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    run(db, "UPDATE sales_order SET status = 'cancelled', expires_at = NULL, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    run(db, "UPDATE sales_order SET status = 'expired', expires_at = NULL, remaining_ms = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET status = 'paid' WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET customer_phone = '   ' WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET customer_tax_id_type = 'nit', customer_tax_id = NULL WHERE id = ?", ORDER_ID);
    reject(db, "UPDATE sales_order SET customer_id = ?, customer_address_id = NULL WHERE id = ?", OTHER_ID, ORDER_ID);
  });

  it("enforces line, event, idempotency, settings checks and restrictive references", () => {
    insertLine(db);
    reject(db, "INSERT INTO sales_order_line (id, order_id, presentation_id, position, quantity, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, 2, 1, 500, 500)", ORDER_ID, ORDER_ID, PRESENTATION_ID);
    reject(db, "INSERT INTO sales_order_line (id, order_id, presentation_id, position, quantity, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, 1, 1, 500, 500)", ORDER_ID, ORDER_ID, OTHER_ID);
    reject(db, "INSERT INTO sales_order_line (id, order_id, presentation_id, position, quantity, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, 2, 0, 500, 0)", ORDER_ID, ORDER_ID, PRESENTATION_ID);
    reject(db, "UPDATE sales_order_line SET unit_price_centavos = -1 WHERE id = ?", OTHER_ID);
    reject(db, "INSERT INTO sales_order_line (id, order_id, presentation_id, position, quantity, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, 2, 1, 500, 500)", ORDER_ID, OTHER_ID, PRESENTATION_ID);

    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'awaiting_payment', 'paid', 'sales-1', NULL, 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'awaiting_payment', 'cancelled', '   ', 'motivo', 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'awaiting_payment', 'cancelled', NULL, '   ', 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'cancelled', 'cancelled', NULL, NULL, 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 0, 'awaiting_payment', 'expired', NULL, NULL, 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 'first', 'awaiting_payment', 'expired', NULL, NULL, 6000)", OTHER_ID, ORDER_ID);
    run(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'awaiting_payment', 'expired', NULL, NULL, 6000)", OTHER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, 1, 'awaiting_payment', 'expired', NULL, NULL, 7000)", ORDER_ID, ORDER_ID);

    reject(db, "INSERT INTO sales_order_idempotency (idempotency_key, order_id) VALUES (?, ?)", IDEMPOTENCY_KEY.toUpperCase(), ORDER_ID);
    run(db, "INSERT INTO sales_order_idempotency (idempotency_key, order_id) VALUES (?, ?)", IDEMPOTENCY_KEY, ORDER_ID);
    reject(db, "INSERT INTO sales_order_idempotency (idempotency_key, order_id) VALUES (?, ?)", ORDER_ID, ORDER_ID);
    reject(db, "INSERT INTO sales_order_idempotency (idempotency_key, order_id) VALUES (?, ?)", OTHER_ID, OTHER_ID);

    reject(db, "INSERT INTO order_settings (singleton, expiry_hours, updated_at) VALUES (1, 0, 1000)");
    reject(db, "INSERT INTO order_settings (singleton, expiry_hours, updated_at) VALUES (1, 721, 1000)");
    reject(db, "INSERT INTO order_settings (singleton, expiry_hours, updated_at) VALUES (1, 24.5, 1000)");
    reject(db, "INSERT INTO order_settings (singleton, expiry_hours, updated_at) VALUES (2, 24, 1000)");
    run(db, "INSERT INTO order_settings (singleton, expiry_hours, updated_at) VALUES (1, 24, 1000)");

    reject(db, "DELETE FROM sales_order WHERE id = ?", ORDER_ID);
    reject(db, "DELETE FROM catalog_presentation WHERE id = ?", PRESENTATION_ID);
  });
});
