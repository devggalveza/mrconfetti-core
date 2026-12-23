import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;
const MAX_SAFE_INTEGER_SQL = sql`9007199254740991`;

export const catalogProduct = sqliteTable(
  "catalog_product",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    check("catalog_product_id_check", sql`length(trim(${table.id})) > 0`),
    check("catalog_product_name_check", sql`length(trim(${table.name})) > 0`),
    check(
      "catalog_product_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= 0)`,
    ),
    check(
      "catalog_product_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogVariant = sqliteTable(
  "catalog_variant",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => catalogProduct.id, restrictReference),
    size: text("size"),
    color: text("color"),
    design: text("design"),
    material: text("material"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("catalog_variant_product_idx").on(table.productId),
    check(
      "catalog_variant_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= 0)`,
    ),
    uniqueIndex("catalog_variant_combination_idx").on(
      table.productId,
      sql`case when ${table.size} is null then '' else ${table.size} end`,
      sql`case when ${table.color} is null then '' else ${table.color} end`,
      sql`case when ${table.design} is null then '' else ${table.design} end`,
      sql`case when ${table.material} is null then '' else ${table.material} end`,
    ),
    check("catalog_variant_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "catalog_variant_attributes_check",
      sql`(${table.size} is null or (typeof(${table.size}) = 'text' and length(trim(${table.size})) > 0 and ${table.size} = trim(${table.size})))
        and (${table.color} is null or (typeof(${table.color}) = 'text' and length(trim(${table.color})) > 0 and ${table.color} = trim(${table.color})))
        and (${table.design} is null or (typeof(${table.design}) = 'text' and length(trim(${table.design})) > 0 and ${table.design} = trim(${table.design})))
        and (${table.material} is null or (typeof(${table.material}) = 'text' and length(trim(${table.material})) > 0 and ${table.material} = trim(${table.material})))`,
    ),
    check(
      "catalog_variant_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogPresentation = sqliteTable(
  "catalog_presentation",
  {
    id: text("id").primaryKey(),
    variantId: text("variant_id")
      .notNull()
      .references(() => catalogVariant.id, restrictReference),
    packagingType: text("packaging_type").notNull(),
    unitsPerPresentation: integer("units_per_presentation").notNull(),
    soldOnlyComplete: integer("sold_only_complete", { mode: "boolean" }).default(sql`0`).notNull(),
    sellingPriceCentavos: integer("selling_price_centavos"),
    costCentavos: integer("cost_centavos"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("catalog_presentation_variant_idx").on(table.variantId),
    check(
      "catalog_presentation_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= 0)`,
    ),
    uniqueIndex("catalog_presentation_combination_idx").on(
      table.variantId,
      table.packagingType,
      table.unitsPerPresentation,
      table.soldOnlyComplete,
    ),
    check("catalog_presentation_id_check", sql`length(trim(${table.id})) > 0`),
    check("catalog_presentation_packaging_check", sql`${table.packagingType} in ('closed_packaging', 'loose_units')`),
    check(
      "catalog_presentation_units_check",
      sql`typeof(${table.unitsPerPresentation}) = 'integer' and ${table.unitsPerPresentation} > 0 and ${table.unitsPerPresentation} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check("catalog_presentation_sold_only_check", sql`${table.soldOnlyComplete} in (0, 1)`),
    check(
      "catalog_presentation_prices_check",
      sql`(${table.sellingPriceCentavos} is null or (typeof(${table.sellingPriceCentavos}) = 'integer' and ${table.sellingPriceCentavos} >= 0 and ${table.sellingPriceCentavos} <= ${MAX_SAFE_INTEGER_SQL}))
        and (${table.costCentavos} is null or (typeof(${table.costCentavos}) = 'integer' and ${table.costCentavos} >= 0 and ${table.costCentavos} <= ${MAX_SAFE_INTEGER_SQL}))`,
    ),
    check(
      "catalog_presentation_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);
