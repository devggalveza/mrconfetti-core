import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTableConfig } from "../../../packages/db/node_modules/drizzle-orm/sqlite-core/index.js";
import {
  customer,
  customerDeliveryAddress,
} from "../../../packages/db/src/customers/schema";

const MIGRATION_SQL = readFileSync(
  new URL("../../../packages/db/src/customers/001-customers.sql", import.meta.url),
  "utf8",
);
const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const ADDRESS_ID = "33333333-3333-4333-8333-333333333333";
const NIT = "12345678-9";

type SqlValue = string | number | null;

function createDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(MIGRATION_SQL);
  return db;
}

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
}

function rows(db: DatabaseSync, sql: string, ...values: SqlValue[]): Record<string, unknown>[] {
  return db.prepare(sql).all(...values);
}

function insertCustomer(
  db: DatabaseSync,
  values: {
    id?: string;
    type?: string;
    name?: string;
    phone?: string | null;
    taxIdType?: string;
    taxId?: string | null;
    archivedAt?: number | null;
  } = {},
): void {
  run(
    db,
    "INSERT INTO customer (id, type, name, phone, tax_id_type, tax_id, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, 1000)",
    values.id ?? CUSTOMER_ID,
    values.type ?? "individual",
    values.name ?? "Ana Pérez",
    values.phone === undefined ? "5555-1234" : values.phone,
    values.taxIdType ?? "consumidor_final",
    values.taxId === undefined ? null : values.taxId,
    values.archivedAt === undefined ? null : values.archivedAt,
  );
}

function insertAddress(
  db: DatabaseSync,
  values: {
    id?: string;
    customerId?: string;
    addressLine?: string;
    municipio?: string | null;
    departamento?: string | null;
    reference?: string | null;
    archivedAt?: number | null;
  } = {},
): void {
  run(
    db,
    "INSERT INTO customer_delivery_address (id, customer_id, address_line, municipio, departamento, reference, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1000, 1000)",
    values.id ?? ADDRESS_ID,
    values.customerId ?? CUSTOMER_ID,
    values.addressLine ?? "5a avenida 10-20 zona 1",
    values.municipio === undefined ? "Guatemala" : values.municipio,
    values.departamento === undefined ? "Guatemala" : values.departamento,
    values.reference === undefined ? "Casa verde" : values.reference,
    values.archivedAt === undefined ? null : values.archivedAt,
  );
}

describe("customers development schema migration", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it("reapplies safely and preserves customer rows", () => {
    insertCustomer(db);
    insertAddress(db);
    const customersBefore = rows(db, "SELECT * FROM customer ORDER BY id");
    const addressesBefore = rows(db, "SELECT * FROM customer_delivery_address ORDER BY id");

    db.exec(MIGRATION_SQL);

    expect(rows(db, "SELECT * FROM customer ORDER BY id")).toEqual(customersBefore);
    expect(rows(db, "SELECT * FROM customer_delivery_address ORDER BY id")).toEqual(addressesBefore);
    expect(
      rows(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'customer%' ORDER BY name",
      ).map((row) => String(row.name)),
    ).toEqual(["customer", "customer_delivery_address"]);
  });

  it("keeps Drizzle tables aligned with SQL columns, primary keys, references and indexes", () => {
    const definitions = [customer, customerDeliveryAddress].map((table) => getTableConfig(table));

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

  it("enforces checks, tax id rules, restrictive references and deliberate non-uniqueness", () => {
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES ('', 'individual', 'Ana', 'consumidor_final', NULL, 0, 0)");
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', '   ', 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', ?, 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID, "a".repeat(201));
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', ' Ana', 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, phone, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', '   ', 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, phone, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', ' 5555', 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, phone, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', ?, 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID, "1".repeat(41));
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'company', 'Ana', 'consumidor_final', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'other', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'nit', NULL, 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'nit', '   ', 0, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'nit', ?, 0, 0)", CUSTOMER_ID, " ".repeat(1) + NIT);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'nit', ?, 0, 0)", CUSTOMER_ID, "1".repeat(31));
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'consumidor_final', ?, 0, 0)", CUSTOMER_ID, NIT);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'consumidor_final', NULL, -1, 0)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'consumidor_final', NULL, 1000, 999)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, archived_at, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'consumidor_final', NULL, 999, 1000, 1000)", CUSTOMER_ID);
    reject(db, "INSERT INTO customer (id, type, name, tax_id_type, tax_id, archived_at, created_at, updated_at) VALUES (?, 'individual', 'Ana', 'consumidor_final', NULL, 2000, 1000, 1500)", CUSTOMER_ID);

    insertCustomer(db, { taxIdType: "consumidor_final", taxId: null });
    insertCustomer(db, { id: OTHER_CUSTOMER_ID, type: "business", name: "Ana Pérez", phone: "5555-1234", taxIdType: "nit", taxId: NIT });
    insertCustomer(db, { id: "44444444-4444-4444-8444-444444444444", type: "business", name: "Ana Pérez", phone: "5555-1234", taxIdType: "nit", taxId: NIT });
    insertCustomer(db, { id: "55555555-5555-4555-8555-555555555555", taxIdType: "consumidor_final", taxId: null });
    insertCustomer(db, { id: "66666666-6666-4666-8666-666666666666", phone: null });
    insertCustomer(db, { id: "77777777-7777-4777-8777-777777777777", archivedAt: 1000 });

    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, created_at, updated_at) VALUES (?, ?, '5a avenida', 0, 0)", ADDRESS_ID, "99999999-9999-4999-8999-999999999999");
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, created_at, updated_at) VALUES (?, ?, '   ', 0, 0)", ADDRESS_ID, CUSTOMER_ID);
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, created_at, updated_at) VALUES (?, ?, ?, 0, 0)", ADDRESS_ID, CUSTOMER_ID, "a".repeat(301));
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, municipio, created_at, updated_at) VALUES (?, ?, '5a avenida', ' ', 0, 0)", ADDRESS_ID, CUSTOMER_ID);
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, departamento, created_at, updated_at) VALUES (?, ?, '5a avenida', ?, 0, 0)", ADDRESS_ID, CUSTOMER_ID, "d".repeat(101));
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, reference, created_at, updated_at) VALUES (?, ?, '5a avenida', ' ref', 0, 0)", ADDRESS_ID, CUSTOMER_ID);
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, reference, created_at, updated_at) VALUES (?, ?, '5a avenida', ?, 0, 0)", ADDRESS_ID, CUSTOMER_ID, "r".repeat(301));
    reject(db, "INSERT INTO customer_delivery_address (id, customer_id, address_line, archived_at, created_at, updated_at) VALUES (?, ?, '5a avenida', 2000, 1000, 1500)", ADDRESS_ID, CUSTOMER_ID);

    insertAddress(db);
    insertAddress(db, { id: "88888888-8888-4888-8888-888888888888", addressLine: "5a avenida 10-20 zona 1" });
    insertAddress(db, {
      id: "99999999-9999-4999-8999-999999999999",
      customerId: OTHER_CUSTOMER_ID,
      municipio: null,
      departamento: null,
      reference: null,
      archivedAt: 1000,
    });

    reject(db, "DELETE FROM customer WHERE id = ?", CUSTOMER_ID);
    run(db, "DELETE FROM customer_delivery_address WHERE id = ?", ADDRESS_ID);
    expect(rows(db, "SELECT id FROM customer WHERE id = ?", CUSTOMER_ID)).toHaveLength(1);
  });
});
