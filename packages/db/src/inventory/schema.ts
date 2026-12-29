import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { catalogPresentation } from "../catalog/schema";
import { salesOrder } from "../orders/schema";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;
const MAX_SAFE_INTEGER_SQL = sql`9007199254740991`;

export const inventoryMovementIdempotency = sqliteTable(
  "inventory_movement_idempotency",
  {
    idempotencyKey: text("idempotency_key").primaryKey(),
    movementId: text("movement_id")
      .notNull()
      .unique()
      .references(() => inventoryStockMovement.id, restrictReference),
  },
  (table) => [
    check(
      "inventory_movement_idempotency_key_check",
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
      "inventory_movement_idempotency_movement_check",
      sql`length(trim(${table.movementId})) > 0`,
    ),
  ],
);

export const inventoryStockMovement = sqliteTable(
  "inventory_stock_movement",
  {
    id: text("id").primaryKey(),
    presentationId: text("presentation_id")
      .notNull()
      .references(() => catalogPresentation.id, restrictReference),
    kind: text("kind").notNull(),
    direction: text("direction"),
    quantity: integer("quantity").notNull(),
    reason: text("reason"),
    actorId: text("actor_id"),
    orderId: text("order_id").references(() => salesOrder.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("inventory_stock_movement_presentation_idx").on(table.presentationId),
    index("inventory_stock_movement_order_idx").on(table.orderId),
    check("inventory_stock_movement_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "inventory_stock_movement_kind_check",
      sql`${table.kind} in ('receipt', 'adjustment', 'reservation', 'reservation_release')`,
    ),
    check(
      "inventory_stock_movement_direction_check",
      sql`(${table.kind} = 'adjustment' and ${table.direction} is not null and ${table.direction} in ('increase', 'decrease'))
        or (${table.kind} <> 'adjustment' and ${table.direction} is null)`,
    ),
    check(
      "inventory_stock_movement_quantity_check",
      sql`typeof(${table.quantity}) = 'integer' and ${table.quantity} > 0 and ${table.quantity} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "inventory_stock_movement_reason_check",
      sql`${table.reason} is null or (typeof(${table.reason}) = 'text' and length(trim(${table.reason})) > 0 and ${table.reason} = trim(${table.reason}))`,
    ),
    check(
      "inventory_stock_movement_actor_check",
      sql`${table.actorId} is null or (typeof(${table.actorId}) = 'text' and length(trim(${table.actorId})) > 0 and ${table.actorId} = trim(${table.actorId}))`,
    ),
    check(
      "inventory_stock_movement_adjustment_reason_check",
      sql`${table.kind} <> 'adjustment' or ${table.reason} is not null`,
    ),
    check(
      "inventory_stock_movement_time_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0`,
    ),
  ],
);

export const inventoryPackageOpening = sqliteTable(
  "inventory_package_opening",
  {
    id: text("id").primaryKey(),
    sourceMovementId: text("source_movement_id")
      .notNull()
      .unique()
      .references(() => inventoryStockMovement.id, restrictReference),
    targetMovementId: text("target_movement_id")
      .notNull()
      .unique()
      .references(() => inventoryStockMovement.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("inventory_package_opening_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "inventory_package_opening_source_check",
      sql`length(trim(${table.sourceMovementId})) > 0`,
    ),
    check(
      "inventory_package_opening_target_check",
      sql`length(trim(${table.targetMovementId})) > 0`,
    ),
    check(
      "inventory_package_opening_distinct_check",
      sql`${table.sourceMovementId} <> ${table.targetMovementId}`,
    ),
    check(
      "inventory_package_opening_time_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0`,
    ),
  ],
);
