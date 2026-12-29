import { isCatalogError, type CatalogErrorCode } from "@mrconfetti-core/db/catalog/catalog";

export type MappedCatalogError = {
  status: 400 | 404 | 409 | 500;
  message: string;
};

export const ERROR_RESPONSES: Record<CatalogErrorCode, MappedCatalogError> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  PRODUCT_NOT_FOUND: { status: 404, message: "Catalog product not found" },
  VARIANT_NOT_FOUND: { status: 404, message: "Catalog variant not found" },
  PRESENTATION_NOT_FOUND: { status: 404, message: "Catalog presentation not found" },
  ATTRIBUTE_NOT_FOUND: { status: 404, message: "Catalog variant attribute not found" },
  CATEGORY_NOT_FOUND: { status: 404, message: "Catalog category not found" },
  TAG_NOT_FOUND: { status: 404, message: "Catalog tag not found" },
  DUPLICATE_VARIANT: {
    status: 409,
    message: "Catalog variant combination already exists for product",
  },
  DUPLICATE_PRESENTATION: {
    status: 409,
    message: "Catalog presentation combination already exists for variant",
  },
  DUPLICATE_ATTRIBUTE: {
    status: 409,
    message: "Catalog variant attribute name already exists for product",
  },
  DUPLICATE_CATEGORY: {
    status: 409,
    message: "Catalog category name already exists among its siblings",
  },
  DUPLICATE_TAG: {
    status: 409,
    message: "Catalog tag name already exists",
  },
  PRESENTATION_HAS_STOCK_MOVEMENTS: {
    status: 409,
    message: "Catalog presentation with stock movements cannot change packaging or units",
  },
  ATTRIBUTE_HAS_VALUES: {
    status: 409,
    message: "Catalog variant attribute with values cannot be deleted",
  },
  PRODUCT_ARCHIVED: { status: 409, message: "Catalog product is archived" },
  VARIANT_ARCHIVED: { status: 409, message: "Catalog variant is archived" },
  PRESENTATION_ARCHIVED: { status: 409, message: "Catalog presentation is archived" },
  CATEGORY_ARCHIVED: { status: 409, message: "Catalog category is archived" },
  TAG_ARCHIVED: { status: 409, message: "Catalog tag is archived" },
  CATEGORY_HAS_CHILDREN: {
    status: 409,
    message: "Catalog category with children cannot be archived",
  },
  CATEGORY_HAS_PRODUCTS: {
    status: 409,
    message: "Catalog category with active products cannot be archived",
  },
  INVALID_CATEGORY_PARENT: {
    status: 400,
    message: "Catalog category parent would exceed two levels or create a cycle",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

export function mapCatalogError(error: unknown): MappedCatalogError {
  if (isCatalogError(error)) {
    const mapped = ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}
