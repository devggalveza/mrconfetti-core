import { z } from "zod";

import {
  databaseErrorText,
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import { foldSearchText } from "../search";

export const CATALOG_ERROR_CODES = [
  "INVALID_INPUT", "INVALID_DATABASE_PATH", "PRODUCT_NOT_FOUND", "VARIANT_NOT_FOUND",
  "PRESENTATION_NOT_FOUND", "ATTRIBUTE_NOT_FOUND", "DUPLICATE_VARIANT",
  "DUPLICATE_PRESENTATION", "DUPLICATE_ATTRIBUTE", "PRESENTATION_HAS_STOCK_MOVEMENTS",
  "ATTRIBUTE_HAS_VALUES", "PRODUCT_ARCHIVED", "VARIANT_ARCHIVED", "PRESENTATION_ARCHIVED",
  "CATEGORY_NOT_FOUND", "TAG_NOT_FOUND", "DUPLICATE_CATEGORY", "DUPLICATE_TAG",
  "CATEGORY_ARCHIVED", "TAG_ARCHIVED", "CATEGORY_HAS_CHILDREN", "CATEGORY_HAS_PRODUCTS",
  "INVALID_CATEGORY_PARENT", "FOREIGN_KEYS_DISABLED", "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type CatalogErrorCode = (typeof CATALOG_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<CatalogErrorCode, string> = {
  INVALID_INPUT: "Invalid catalog operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  PRODUCT_NOT_FOUND: "Catalog product not found",
  VARIANT_NOT_FOUND: "Catalog variant not found",
  PRESENTATION_NOT_FOUND: "Catalog presentation not found",
  ATTRIBUTE_NOT_FOUND: "Catalog variant attribute not found",
  DUPLICATE_VARIANT: "Catalog variant combination already exists for product",
  DUPLICATE_PRESENTATION: "Catalog presentation combination already exists for variant",
  DUPLICATE_ATTRIBUTE: "Catalog variant attribute name already exists for product",
  PRESENTATION_HAS_STOCK_MOVEMENTS:
    "Catalog presentation with stock movements cannot change packaging or units",
  ATTRIBUTE_HAS_VALUES: "Catalog variant attribute with values cannot be deleted",
  PRODUCT_ARCHIVED: "Catalog product is archived",
  VARIANT_ARCHIVED: "Catalog variant is archived",
  PRESENTATION_ARCHIVED: "Catalog presentation is archived",
  CATEGORY_NOT_FOUND: "Catalog category not found",
  TAG_NOT_FOUND: "Catalog tag not found",
  DUPLICATE_CATEGORY: "Catalog category name already exists among its siblings",
  DUPLICATE_TAG: "Catalog tag name already exists",
  CATEGORY_ARCHIVED: "Catalog category is archived",
  TAG_ARCHIVED: "Catalog tag is archived",
  CATEGORY_HAS_CHILDREN: "Catalog category with children cannot be archived",
  CATEGORY_HAS_PRODUCTS: "Catalog category with active products cannot be archived",
  INVALID_CATEGORY_PARENT: "Catalog category parent would exceed two levels or create a cycle",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Catalog operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Catalog persistence failed",
};

export class CatalogError extends Error {
  readonly code: CatalogErrorCode;
  constructor(code: CatalogErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "CatalogError";
    this.code = code;
  }
}

export const isCatalogError = (error: unknown): error is CatalogError => error instanceof CatalogError;

export const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new CatalogError("INVALID_INPUT");
  return result.data;
};

export const mapError = (error: unknown): CatalogError => {
  if (isCatalogError(error)) return error;
  if (isDatabaseConcurrencyConflict(error)) return new CatalogError("CONCURRENCY_CONFLICT");
  const text = databaseErrorText(error);
  if (
    text.includes("catalog_variant_attribute_product_name_idx") ||
    text.includes("unique constraint failed: catalog_variant_attribute.")
  ) {
    return new CatalogError("DUPLICATE_ATTRIBUTE");
  }
  if (
    text.includes("catalog_variant_combination_idx") ||
    text.includes("unique constraint failed: catalog_variant.")
  ) {
    return new CatalogError("DUPLICATE_VARIANT");
  }
  if (
    text.includes("catalog_presentation_combination_idx") ||
    text.includes("unique constraint failed: catalog_presentation.")
  ) {
    return new CatalogError("DUPLICATE_PRESENTATION");
  }
  if (
    text.includes("catalog_category_root_name_idx") ||
    text.includes("catalog_category_sibling_name_idx") ||
    text.includes("unique constraint failed: catalog_category.")
  ) {
    return new CatalogError("DUPLICATE_CATEGORY");
  }
  if (
    text.includes("catalog_tag_normalized_name_idx") ||
    text.includes("unique constraint failed: catalog_tag.")
  ) {
    return new CatalogError("DUPLICATE_TAG");
  }
  return new CatalogError("PERSISTENCE_FAILED");
};

export const withCatalogWriteTransaction = <
  TSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<TResult>,
): Promise<TResult> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new CatalogError(code),
      mapError,
    },
    work,
  );

export const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new CatalogError(code));
};

export const normalizeName = (name: string): string => foldSearchText(name.trim());
