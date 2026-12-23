import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { catalogPresentation } from "../catalog/schema";
import { customer, customerDeliveryAddress } from "../customers/schema";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;
const MAX_SAFE_INTEGER_SQL = sql`9007199254740991`;

export const orderSettings = sqliteTable(
  "order_settings",
  {
    singleton: integer("singleton").primaryKey(),
    expiryHours: integer("expiry_hours").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("order_settings_singleton_check", sql`${table.singleton} = 1`),
    check(
      "order_settings_expiry_hours_check",
      sql`typeof(${table.expiryHours}) = 'integer' and ${table.expiryHours} >= 1 and ${table.expiryHours} <= 720`,
    ),
    check(
      "order_settings_time_check",
      sql`typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= 0`,
    ),
  ],
);

export const salesOrder = sqliteTable(
  "sales_order",
  {
    id: text("id").primaryKey(),
    status: text("status").notNull(),
    customerId: text("customer_id").references(() => customer.id, restrictReference),
    customerAddressId: text("customer_address_id").references(
      () => customerDeliveryAddress.id,
      restrictReference,
    ),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone"),
    customerTaxIdType: text("customer_tax_id_type").notNull(),
    customerTaxId: text("customer_tax_id"),
    addressLine: text("address_line").notNull(),
    addressMunicipio: text("address_municipio"),
    addressDepartamento: text("address_departamento"),
    addressReference: text("address_reference"),
    totalCentavos: integer("total_centavos").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    remainingMs: integer("remaining_ms"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("sales_order_created_idx").on(table.createdAt, table.id),
    index("sales_order_status_created_idx").on(table.status, table.createdAt, table.id),
    check("sales_order_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "sales_order_status_check",
      sql`${table.status} in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')`,
    ),
    check(
      "sales_order_customer_source_check",
      sql`(${table.customerId} is null) = (${table.customerAddressId} is null)`,
    ),
    check(
      "sales_order_customer_name_check",
      sql`typeof(${table.customerName}) = 'text' and length(trim(${table.customerName})) > 0 and ${table.customerName} = trim(${table.customerName}) and length(${table.customerName}) <= 200`,
    ),
    check(
      "sales_order_customer_phone_check",
      sql`${table.customerPhone} is null or (typeof(${table.customerPhone}) = 'text' and length(trim(${table.customerPhone})) > 0 and ${table.customerPhone} = trim(${table.customerPhone}) and length(${table.customerPhone}) <= 40)`,
    ),
    check(
      "sales_order_customer_tax_id_type_check",
      sql`${table.customerTaxIdType} in ('nit', 'consumidor_final')`,
    ),
    check(
      "sales_order_customer_tax_id_check",
      sql`(${table.customerTaxIdType} = 'nit' and ${table.customerTaxId} is not null and typeof(${table.customerTaxId}) = 'text' and length(trim(${table.customerTaxId})) > 0 and ${table.customerTaxId} = trim(${table.customerTaxId}) and length(${table.customerTaxId}) <= 30)
        or (${table.customerTaxIdType} = 'consumidor_final' and ${table.customerTaxId} is null)`,
    ),
    check(
      "sales_order_address_line_check",
      sql`typeof(${table.addressLine}) = 'text' and length(trim(${table.addressLine})) > 0 and ${table.addressLine} = trim(${table.addressLine}) and length(${table.addressLine}) <= 300`,
    ),
    check(
      "sales_order_address_municipio_check",
      sql`${table.addressMunicipio} is null or (typeof(${table.addressMunicipio}) = 'text' and length(trim(${table.addressMunicipio})) > 0 and ${table.addressMunicipio} = trim(${table.addressMunicipio}) and length(${table.addressMunicipio}) <= 100)`,
    ),
    check(
      "sales_order_address_departamento_check",
      sql`${table.addressDepartamento} is null or (typeof(${table.addressDepartamento}) = 'text' and length(trim(${table.addressDepartamento})) > 0 and ${table.addressDepartamento} = trim(${table.addressDepartamento}) and length(${table.addressDepartamento}) <= 100)`,
    ),
    check(
      "sales_order_address_reference_check",
      sql`${table.addressReference} is null or (typeof(${table.addressReference}) = 'text' and length(trim(${table.addressReference})) > 0 and ${table.addressReference} = trim(${table.addressReference}) and length(${table.addressReference}) <= 300)`,
    ),
    check(
      "sales_order_total_check",
      sql`typeof(${table.totalCentavos}) = 'integer' and ${table.totalCentavos} >= 0 and ${table.totalCentavos} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "sales_order_state_expiry_check",
      sql`(${table.status} = 'awaiting_payment' and ${table.expiresAt} is not null and typeof(${table.expiresAt}) = 'integer' and ${table.expiresAt} >= 0 and ${table.expiresAt} > ${table.createdAt} and ${table.remainingMs} is null)
        or (${table.status} = 'payment_review' and ${table.expiresAt} is null and ${table.remainingMs} is not null and typeof(${table.remainingMs}) = 'integer' and ${table.remainingMs} > 0 and ${table.remainingMs} <= ${MAX_SAFE_INTEGER_SQL})
        or (${table.status} in ('confirmed', 'cancelled', 'expired') and ${table.expiresAt} is null and ${table.remainingMs} is null)`,
    ),
    check(
      "sales_order_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const salesOrderLine = sqliteTable(
  "sales_order_line",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => salesOrder.id, restrictReference),
    presentationId: text("presentation_id")
      .notNull()
      .references(() => catalogPresentation.id, restrictReference),
    position: integer("position").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCentavos: integer("unit_price_centavos").notNull(),
    lineTotalCentavos: integer("line_total_centavos").notNull(),
  },
  (table) => [
    uniqueIndex("sales_order_line_order_presentation_idx").on(
      table.orderId,
      table.presentationId,
    ),
    uniqueIndex("sales_order_line_order_position_idx").on(table.orderId, table.position),
    check("sales_order_line_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "sales_order_line_position_check",
      sql`typeof(${table.position}) = 'integer' and ${table.position} > 0`,
    ),
    check(
      "sales_order_line_quantity_check",
      sql`typeof(${table.quantity}) = 'integer' and ${table.quantity} > 0 and ${table.quantity} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "sales_order_line_prices_check",
      sql`typeof(${table.unitPriceCentavos}) = 'integer' and ${table.unitPriceCentavos} >= 0 and ${table.unitPriceCentavos} <= ${MAX_SAFE_INTEGER_SQL}
        and typeof(${table.lineTotalCentavos}) = 'integer' and ${table.lineTotalCentavos} >= 0 and ${table.lineTotalCentavos} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
  ],
);

export const salesOrderEvent = sqliteTable(
  "sales_order_event",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => salesOrder.id, restrictReference),
    position: integer("position").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actorId: text("actor_id"),
    reason: text("reason"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("sales_order_event_order_position_idx").on(table.orderId, table.position),
    check("sales_order_event_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "sales_order_event_position_check",
      sql`typeof(${table.position}) = 'integer' and ${table.position} > 0 and ${table.position} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "sales_order_event_from_status_check",
      sql`${table.fromStatus} is null or ${table.fromStatus} in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')`,
    ),
    check(
      "sales_order_event_to_status_check",
      sql`${table.toStatus} in ('awaiting_payment', 'payment_review', 'confirmed', 'cancelled', 'expired')`,
    ),
    check(
      "sales_order_event_transition_check",
      sql`${table.fromStatus} is null or ${table.fromStatus} <> ${table.toStatus}`,
    ),
    check(
      "sales_order_event_actor_check",
      sql`${table.actorId} is null or (typeof(${table.actorId}) = 'text' and length(trim(${table.actorId})) > 0 and ${table.actorId} = trim(${table.actorId}))`,
    ),
    check(
      "sales_order_event_reason_check",
      sql`${table.reason} is null or (typeof(${table.reason}) = 'text' and length(trim(${table.reason})) > 0 and ${table.reason} = trim(${table.reason}))`,
    ),
    check(
      "sales_order_event_time_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0`,
    ),
  ],
);

export const salesOrderIdempotency = sqliteTable(
  "sales_order_idempotency",
  {
    idempotencyKey: text("idempotency_key").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .unique()
      .references(() => salesOrder.id, restrictReference),
  },
  (table) => [
    check(
      "sales_order_idempotency_key_check",
      sql`typeof(${table.idempotencyKey}) = 'text'
        and length(${table.idempotencyKey}) = 36
        and ${table.idempotencyKey} = lower(${table.idempotencyKey})
        and substr(${table.idempotencyKey}, 9, 1) = '-'
        and substr(${table.idempotencyKey}, 14, 1) = '-'
        and substr(${table.idempotencyKey}, 19, 1) = '-'
        and substr(${table.idempotencyKey}, 24, 1) = '-'
        and length(replace(${table.idempotencyKey}, '-', '')) = 32
        and replace(${table.idempotencyKey}, '-', '') not glob '*[^0-9a-f]*'`,
    ),
    check(
      "sales_order_idempotency_order_check",
      sql`length(trim(${table.orderId})) > 0`,
    ),
  ],
);
