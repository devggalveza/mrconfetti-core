import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;

export const customer = sqliteTable(
  "customer",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    taxIdType: text("tax_id_type").notNull(),
    taxId: text("tax_id"),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("customer_id_check", sql`length(trim(${table.id})) > 0`),
    check("customer_type_check", sql`${table.type} in ('individual', 'business')`),
    check(
      "customer_name_check",
      sql`typeof(${table.name}) = 'text' and length(trim(${table.name})) > 0 and ${table.name} = trim(${table.name}) and length(${table.name}) <= 200`,
    ),
    check(
      "customer_phone_check",
      sql`${table.phone} is null or (typeof(${table.phone}) = 'text' and length(trim(${table.phone})) > 0 and ${table.phone} = trim(${table.phone}) and length(${table.phone}) <= 40)`,
    ),
    check("customer_tax_id_type_check", sql`${table.taxIdType} in ('nit', 'consumidor_final')`),
    check(
      "customer_tax_id_check",
      sql`(${table.taxIdType} = 'nit' and ${table.taxId} is not null and typeof(${table.taxId}) = 'text' and length(trim(${table.taxId})) > 0 and ${table.taxId} = trim(${table.taxId}) and length(${table.taxId}) <= 30)
        or (${table.taxIdType} = 'consumidor_final' and ${table.taxId} is null)`,
    ),
    check(
      "customer_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= ${table.createdAt} and ${table.archivedAt} <= ${table.updatedAt})`,
    ),
    check(
      "customer_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const customerDeliveryAddress = sqliteTable(
  "customer_delivery_address",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customer.id, restrictReference),
    addressLine: text("address_line").notNull(),
    municipio: text("municipio"),
    departamento: text("departamento"),
    reference: text("reference"),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("customer_delivery_address_customer_idx").on(table.customerId),
    check("customer_delivery_address_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "customer_delivery_address_line_check",
      sql`typeof(${table.addressLine}) = 'text' and length(trim(${table.addressLine})) > 0 and ${table.addressLine} = trim(${table.addressLine}) and length(${table.addressLine}) <= 300`,
    ),
    check(
      "customer_delivery_address_municipio_check",
      sql`${table.municipio} is null or (typeof(${table.municipio}) = 'text' and length(trim(${table.municipio})) > 0 and ${table.municipio} = trim(${table.municipio}) and length(${table.municipio}) <= 100)`,
    ),
    check(
      "customer_delivery_address_departamento_check",
      sql`${table.departamento} is null or (typeof(${table.departamento}) = 'text' and length(trim(${table.departamento})) > 0 and ${table.departamento} = trim(${table.departamento}) and length(${table.departamento}) <= 100)`,
    ),
    check(
      "customer_delivery_address_reference_check",
      sql`${table.reference} is null or (typeof(${table.reference}) = 'text' and length(trim(${table.reference})) > 0 and ${table.reference} = trim(${table.reference}) and length(${table.reference}) <= 300)`,
    ),
    check(
      "customer_delivery_address_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= ${table.createdAt} and ${table.archivedAt} <= ${table.updatedAt})`,
    ),
    check(
      "customer_delivery_address_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);
