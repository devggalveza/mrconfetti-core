import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;
const MAX_SAFE_INTEGER_SQL = sql`9007199254740991`;

export const catalogCategory = sqliteTable(
  "catalog_category",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => catalogCategory.id, restrictReference),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("catalog_category_parent_idx").on(table.parentId),
    uniqueIndex("catalog_category_root_name_idx")
      .on(table.normalizedName)
      .where(sql`${table.parentId} is null`),
    uniqueIndex("catalog_category_sibling_name_idx")
      .on(table.parentId, table.normalizedName)
      .where(sql`${table.parentId} is not null`),
    check("catalog_category_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "catalog_category_name_check",
      sql`typeof(${table.name}) = 'text' and length(trim(${table.name})) > 0 and ${table.name} = trim(${table.name})`,
    ),
    check(
      "catalog_category_normalized_name_check",
      sql`typeof(${table.normalizedName}) = 'text' and length(trim(${table.normalizedName})) > 0 and ${table.normalizedName} = trim(${table.normalizedName}) and ${table.normalizedName} = lower(${table.normalizedName})`,
    ),
    check(
      "catalog_category_parent_check",
      sql`${table.parentId} is null or (${table.parentId} <> ${table.id} and typeof(${table.parentId}) = 'text' and length(trim(${table.parentId})) > 0)`,
    ),
    check(
      "catalog_category_sort_order_check",
      sql`typeof(${table.sortOrder}) = 'integer' and ${table.sortOrder} >= 0 and ${table.sortOrder} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "catalog_category_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= 0)`,
    ),
    check(
      "catalog_category_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogTag = sqliteTable(
  "catalog_tag",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("catalog_tag_normalized_name_idx").on(table.normalizedName),
    check("catalog_tag_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "catalog_tag_name_check",
      sql`typeof(${table.name}) = 'text' and length(trim(${table.name})) > 0 and ${table.name} = trim(${table.name})`,
    ),
    check(
      "catalog_tag_normalized_name_check",
      sql`typeof(${table.normalizedName}) = 'text' and length(trim(${table.normalizedName})) > 0 and ${table.normalizedName} = trim(${table.normalizedName}) and ${table.normalizedName} = lower(${table.normalizedName})`,
    ),
    check(
      "catalog_tag_archived_check",
      sql`${table.archivedAt} is null or (typeof(${table.archivedAt}) = 'integer' and ${table.archivedAt} >= 0)`,
    ),
    check(
      "catalog_tag_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogProduct = sqliteTable(
  "catalog_product",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    categoryId: text("category_id").references(() => catalogCategory.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("catalog_product_category_idx").on(table.categoryId),
    check("catalog_product_id_check", sql`length(trim(${table.id})) > 0`),
    check("catalog_product_name_check", sql`length(trim(${table.name})) > 0`),
    check(
      "catalog_product_category_check",
      sql`${table.categoryId} is null or (typeof(${table.categoryId}) = 'text' and length(trim(${table.categoryId})) > 0)`,
    ),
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

export const catalogProductTag = sqliteTable(
  "catalog_product_tag",
  {
    productId: text("product_id")
      .notNull()
      .references(() => catalogProduct.id, restrictReference),
    tagId: text("tag_id")
      .notNull()
      .references(() => catalogTag.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.tagId] }),
    index("catalog_product_tag_tag_idx").on(table.tagId),
    check(
      "catalog_product_tag_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogVariantAttribute = sqliteTable(
  "catalog_variant_attribute",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => catalogProduct.id, restrictReference),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    position: integer("position").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("catalog_variant_attribute_product_idx").on(table.productId),
    uniqueIndex("catalog_variant_attribute_product_name_idx").on(
      table.productId,
      table.normalizedName,
    ),
    check("catalog_variant_attribute_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "catalog_variant_attribute_name_check",
      sql`typeof(${table.name}) = 'text' and length(trim(${table.name})) > 0 and ${table.name} = trim(${table.name})`,
    ),
    check(
      "catalog_variant_attribute_normalized_name_check",
      sql`typeof(${table.normalizedName}) = 'text' and length(trim(${table.normalizedName})) > 0 and ${table.normalizedName} = trim(${table.normalizedName}) and ${table.normalizedName} = lower(${table.normalizedName})`,
    ),
    check(
      "catalog_variant_attribute_position_check",
      sql`typeof(${table.position}) = 'integer' and ${table.position} >= 0 and ${table.position} <= ${MAX_SAFE_INTEGER_SQL}`,
    ),
    check(
      "catalog_variant_attribute_times_check",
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
    combinationKey: text("combination_key").notNull(),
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
      table.combinationKey,
    ),
    check("catalog_variant_id_check", sql`length(trim(${table.id})) > 0`),
    check(
      "catalog_variant_combination_key_check",
      sql`typeof(${table.combinationKey}) = 'text' and json_valid(${table.combinationKey}) and json_type(${table.combinationKey}) = 'array'`,
    ),
    check(
      "catalog_variant_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0 and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const catalogVariantAttributeValue = sqliteTable(
  "catalog_variant_attribute_value",
  {
    variantId: text("variant_id")
      .notNull()
      .references(() => catalogVariant.id, restrictReference),
    attributeId: text("attribute_id")
      .notNull()
      .references(() => catalogVariantAttribute.id, restrictReference),
    value: text("value").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.variantId, table.attributeId] }),
    index("catalog_variant_attribute_value_attribute_idx").on(table.attributeId),
    check(
      "catalog_variant_attribute_value_value_check",
      sql`typeof(${table.value}) = 'text' and length(trim(${table.value})) > 0 and ${table.value} = trim(${table.value})`,
    ),
    check(
      "catalog_variant_attribute_value_times_check",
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
