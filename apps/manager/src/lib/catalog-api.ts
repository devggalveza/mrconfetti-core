import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantAttributeBodySchema,
  AddCatalogVariantBodySchema,
  CatalogAdministrationPresentationSchema,
  CatalogErrorResponseSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogVariantAttributeSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductAttributeBodySchema,
  CreateCatalogProductBodySchema,
  CreateCatalogProductVariantBodySchema,
  ListCatalogQuerySchema,
  RenameCatalogVariantAttributeBodySchema,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  type AddCatalogPresentationBody,
  type AddCatalogVariantAttributeBody,
  type AddCatalogVariantBody,
  type CatalogAdministrationPresentation,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogProductListResponse,
  type CatalogProductResponse,
  type CatalogSalesPresentation,
  type CatalogVariantAttribute,
  type CatalogVariantAttributeValue,
  type CatalogVariantResponse,
  type CreateCatalogProductAttributeBody,
  type CreateCatalogProductBody,
  type CreateCatalogProductVariantBody,
  type ListCatalogQuery,
  type RenameCatalogVariantAttributeBody,
  type UpdateCatalogPresentationBody,
  type UpdateCatalogPresentationPricesBody,
  type UpdateCatalogProductBody,
  type UpdateCatalogVariantBody,
} from "./catalog-contracts";
import { openTimedRequest } from "./server-api";

export {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantAttributeBodySchema,
  AddCatalogVariantBodySchema,
  CatalogErrorResponseSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogVariantAttributeSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductAttributeBodySchema,
  CreateCatalogProductBodySchema,
  CreateCatalogProductVariantBodySchema,
  ListCatalogQuerySchema,
  RenameCatalogVariantAttributeBodySchema,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
};
export type {
  AddCatalogPresentationBody,
  AddCatalogVariantAttributeBody,
  AddCatalogVariantBody,
  CatalogAdministrationPresentation,
  CatalogPackagingType,
  CatalogPresentationResponse,
  CatalogProductListResponse,
  CatalogProductResponse,
  CatalogSalesPresentation,
  CatalogVariantAttribute,
  CatalogVariantAttributeValue,
  CatalogVariantResponse,
  CreateCatalogProductAttributeBody,
  CreateCatalogProductBody,
  CreateCatalogProductVariantBody,
  ListCatalogQuery,
  RenameCatalogVariantAttributeBody,
  UpdateCatalogPresentationBody,
  UpdateCatalogPresentationPricesBody,
  UpdateCatalogProductBody,
  UpdateCatalogVariantBody,
};

export type CatalogFailure =
  | { kind: "forbidden" }
  | { kind: "unauthenticated" }
  | { kind: "invalid"; message: string | null }
  | { kind: "conflict"; message: string | null }
  | { kind: "not-found"; message: string | null }
  | { kind: "unavailable" };

export type CatalogResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: CatalogFailure };

type Parseable<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
};

const JSON_HEADERS = { "Content-Type": "application/json" };

export const CATALOG_NEUTRAL_CONFLICT_MESSAGE =
  "Otro cambio se guardó al mismo tiempo; intentá de nuevo.";

export const CATALOG_DUPLICATE_VARIANT_MESSAGE =
  "Catalog variant combination already exists for product";

export const CATALOG_DUPLICATE_PRESENTATION_MESSAGE =
  "Catalog presentation combination already exists for variant";

export const CATALOG_PRESENTATION_STOCK_MOVEMENTS_MESSAGE =
  "Catalog presentation with stock movements cannot change packaging or units";

export const CATALOG_DUPLICATE_ATTRIBUTE_MESSAGE =
  "Catalog variant attribute name already exists for product";

export const CATALOG_ATTRIBUTE_HAS_VALUES_MESSAGE =
  "Catalog variant attribute with values cannot be deleted";

export const CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE = "Catalog variant attribute not found";

export const CATALOG_DUPLICATE_ATTRIBUTE_COPY =
  "Ya existe un atributo con ese nombre para este producto.";

export const CATALOG_ATTRIBUTE_HAS_VALUES_COPY =
  "No se puede eliminar un atributo que ya tiene valores en variantes.";

export const CATALOG_ATTRIBUTE_NOT_FOUND_COPY =
  "El atributo ya no existe. Recargá el producto e intentá de nuevo.";

export function catalogArchivedConflictCopy(message: string | null): string | null {
  if (message === "Catalog product is archived") {
    return "El producto está archivado y no se puede modificar.";
  }
  if (message === "Catalog variant is archived") {
    return "La variante está archivada y no se puede modificar.";
  }
  if (message === "Catalog presentation is archived") {
    return "La presentación está archivada y no se puede modificar.";
  }
  if (message === "Catalog category is archived") {
    return "La categoría está archivada y no se puede asignar.";
  }
  if (message === "Catalog tag is archived") {
    return "La etiqueta está archivada y no se puede asignar.";
  }
  return null;
}

export function catalogAttributeConflictCopy(message: string | null): string | null {
  if (message === CATALOG_DUPLICATE_ATTRIBUTE_MESSAGE) {
    return CATALOG_DUPLICATE_ATTRIBUTE_COPY;
  }
  if (message === CATALOG_ATTRIBUTE_HAS_VALUES_MESSAGE) {
    return CATALOG_ATTRIBUTE_HAS_VALUES_COPY;
  }
  return null;
}

export function catalogConflictCopy(message: string | null): string {
  return (
    catalogArchivedConflictCopy(message) ??
    catalogAttributeConflictCopy(message) ??
    CATALOG_NEUTRAL_CONFLICT_MESSAGE
  );
}

function readErrorMessage(text: string): string | null {
  try {
    const payload: unknown = JSON.parse(text);
    const parsed = CatalogErrorResponseSchema.safeParse(payload);
    return parsed.success ? parsed.data.message : null;
  } catch {
    return null;
  }
}

async function catalogRequest<T>(
  base: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    schema: Parseable<T>;
    expectedStatus: number;
  },
): Promise<CatalogResult<T>> {
  try {
    const response = await openTimedRequest(`${base}${path}`, {
      method: options.method,
      credentials: "include",
      cache: options.method === "GET" ? "no-store" : undefined,
      redirect: "error",
      headers: options.body === undefined ? undefined : JSON_HEADERS,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 401) {
      response.close();
      return { ok: false, failure: { kind: "unauthenticated" } };
    }
    if (response.status === 403) {
      response.close();
      return { ok: false, failure: { kind: "forbidden" } };
    }
    if (response.status === 404) {
      return {
        ok: false,
        failure: { kind: "not-found", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 409) {
      return {
        ok: false,
        failure: { kind: "conflict", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 400) {
      return {
        ok: false,
        failure: { kind: "invalid", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status !== options.expectedStatus) {
      response.close();
      return { ok: false, failure: { kind: "unavailable" } };
    }
    const payload: unknown = JSON.parse(await response.text());
    const parsed = options.schema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, failure: { kind: "unavailable" } };
    }
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, failure: { kind: "unavailable" } };
  }
}

export type CatalogListFilters = {
  query?: string;
  includeArchived?: boolean;
  categoryId?: string;
  tagId?: string;
  uncategorized?: boolean;
  limit?: number;
  after?: string;
};

export function listCatalogProducts(base: string, filters: CatalogListFilters = {}) {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query !== undefined && query.length > 0) {
    params.set("query", query);
  }
  if (filters.includeArchived === true) {
    params.set("includeArchived", "true");
  }
  if (filters.categoryId !== undefined && filters.categoryId.length > 0) {
    params.set("categoryId", filters.categoryId);
  }
  if (filters.tagId !== undefined && filters.tagId.length > 0) {
    params.set("tagId", filters.tagId);
  }
  if (filters.uncategorized === true) {
    params.set("uncategorized", "true");
  }
  if (filters.limit !== undefined) {
    params.set("limit", String(filters.limit));
  }
  if (filters.after !== undefined && filters.after.length > 0) {
    params.set("after", filters.after);
  }
  const search = params.toString();
  const path = search.length > 0 ? `/api/catalog/products?${search}` : "/api/catalog/products";
  return catalogRequest<CatalogProductListResponse>(base, path, {
    method: "GET",
    schema: CatalogProductListResponseSchema,
    expectedStatus: 200,
  });
}

export function getCatalogProduct(base: string, productId: string) {
  return catalogRequest<CatalogProductResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}`,
    { method: "GET", schema: CatalogProductResponseSchema, expectedStatus: 200 },
  );
}

export function createCatalogProduct(base: string, body: CreateCatalogProductBody) {
  return catalogRequest<CatalogProductResponse>(base, "/api/catalog/products", {
    method: "POST",
    body,
    schema: CatalogProductResponseSchema,
    expectedStatus: 201,
  });
}

export function updateCatalogProduct(
  base: string,
  productId: string,
  body: UpdateCatalogProductBody,
) {
  return catalogRequest<CatalogProductResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}`,
    { method: "PATCH", body, schema: CatalogProductResponseSchema, expectedStatus: 200 },
  );
}

export function updateCatalogVariant(
  base: string,
  variantId: string,
  body: UpdateCatalogVariantBody,
) {
  return catalogRequest<CatalogVariantResponse>(
    base,
    `/api/catalog/variants/${encodeURIComponent(variantId)}`,
    { method: "PATCH", body, schema: CatalogVariantResponseSchema, expectedStatus: 200 },
  );
}

export function updateCatalogPresentation(
  base: string,
  presentationId: string,
  body: UpdateCatalogPresentationBody,
) {
  return catalogRequest<CatalogPresentationResponse>(
    base,
    `/api/catalog/presentations/${encodeURIComponent(presentationId)}`,
    { method: "PATCH", body, schema: CatalogPresentationResponseSchema, expectedStatus: 200 },
  );
}

export function archiveCatalogProduct(base: string, productId: string) {
  return catalogRequest<CatalogProductResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/archive`,
    { method: "POST", schema: CatalogProductResponseSchema, expectedStatus: 200 },
  );
}

export function unarchiveCatalogProduct(base: string, productId: string) {
  return catalogRequest<CatalogProductResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/unarchive`,
    { method: "POST", schema: CatalogProductResponseSchema, expectedStatus: 200 },
  );
}

export function archiveCatalogVariant(base: string, variantId: string) {
  return catalogRequest<CatalogVariantResponse>(
    base,
    `/api/catalog/variants/${encodeURIComponent(variantId)}/archive`,
    { method: "POST", schema: CatalogVariantResponseSchema, expectedStatus: 200 },
  );
}

export function unarchiveCatalogVariant(base: string, variantId: string) {
  return catalogRequest<CatalogVariantResponse>(
    base,
    `/api/catalog/variants/${encodeURIComponent(variantId)}/unarchive`,
    { method: "POST", schema: CatalogVariantResponseSchema, expectedStatus: 200 },
  );
}

export function archiveCatalogPresentation(base: string, presentationId: string) {
  return catalogRequest<CatalogPresentationResponse>(
    base,
    `/api/catalog/presentations/${encodeURIComponent(presentationId)}/archive`,
    { method: "POST", schema: CatalogPresentationResponseSchema, expectedStatus: 200 },
  );
}

export function unarchiveCatalogPresentation(base: string, presentationId: string) {
  return catalogRequest<CatalogPresentationResponse>(
    base,
    `/api/catalog/presentations/${encodeURIComponent(presentationId)}/unarchive`,
    { method: "POST", schema: CatalogPresentationResponseSchema, expectedStatus: 200 },
  );
}

export function addCatalogVariant(base: string, productId: string, body: AddCatalogVariantBody) {
  return catalogRequest<CatalogVariantResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/variants`,
    { method: "POST", body, schema: CatalogVariantResponseSchema, expectedStatus: 201 },
  );
}

export function addCatalogVariantAttribute(
  base: string,
  productId: string,
  body: AddCatalogVariantAttributeBody,
) {
  return catalogRequest<CatalogVariantAttribute>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/variant-attributes`,
    { method: "POST", body, schema: CatalogVariantAttributeSchema, expectedStatus: 201 },
  );
}

export function renameCatalogVariantAttribute(
  base: string,
  productId: string,
  attributeId: string,
  body: RenameCatalogVariantAttributeBody,
) {
  return catalogRequest<CatalogVariantAttribute>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/variant-attributes/${encodeURIComponent(attributeId)}`,
    { method: "PATCH", body, schema: CatalogVariantAttributeSchema, expectedStatus: 200 },
  );
}

export function deleteCatalogVariantAttribute(
  base: string,
  productId: string,
  attributeId: string,
) {
  return catalogRequest<CatalogVariantAttribute>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/variant-attributes/${encodeURIComponent(attributeId)}`,
    { method: "DELETE", schema: CatalogVariantAttributeSchema, expectedStatus: 200 },
  );
}

export function addCatalogPresentation(
  base: string,
  variantId: string,
  body: AddCatalogPresentationBody,
) {
  return catalogRequest<CatalogPresentationResponse>(
    base,
    `/api/catalog/variants/${encodeURIComponent(variantId)}/presentations`,
    { method: "POST", body, schema: CatalogPresentationResponseSchema, expectedStatus: 201 },
  );
}

export function updateCatalogPresentationPrices(
  base: string,
  presentationId: string,
  body: UpdateCatalogPresentationPricesBody,
) {
  return catalogRequest<CatalogPresentationResponse>(
    base,
    `/api/catalog/presentations/${encodeURIComponent(presentationId)}/prices`,
    {
      method: "PATCH",
      body,
      schema: CatalogPresentationResponseSchema,
      expectedStatus: 200,
    },
  );
}

export function isAdministrationPresentation(
  presentation: CatalogPresentationResponse,
): presentation is CatalogAdministrationPresentation {
  return CatalogAdministrationPresentationSchema.safeParse(presentation).success;
}

export function formatQuetzales(centavos: number): string {
  const whole = Math.floor(centavos / 100);
  const fraction = String(centavos % 100).padStart(2, "0");
  return `Q ${whole}.${fraction}`;
}

export function centavosToInputValue(centavos: number | null | undefined): string {
  if (centavos === null || centavos === undefined) {
    return "";
  }
  const whole = Math.floor(centavos / 100);
  const fraction = String(centavos % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

export function parseQuetzalesInput(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const whole = Number(match[1] ?? "0");
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const centavos = whole * 100 + fraction;
  return Number.isSafeInteger(centavos) ? centavos : null;
}

export function presentationCost(
  presentation: CatalogPresentationResponse,
  canReadCosts: boolean,
): number | null | undefined {
  if (!canReadCosts || !isAdministrationPresentation(presentation)) {
    return undefined;
  }
  return presentation.costCentavos;
}
