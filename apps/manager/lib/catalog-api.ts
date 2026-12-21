import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  CatalogAdministrationPresentationSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  type AddCatalogPresentationBody,
  type AddCatalogVariantBody,
  type CatalogAdministrationPresentation,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogProductListResponse,
  type CatalogProductResponse,
  type CatalogSalesPresentation,
  type CatalogVariantResponse,
  type CreateCatalogProductBody,
  type UpdateCatalogPresentationPricesBody,
} from "./catalog-contracts";
import { openTimedRequest } from "./server-api";

export {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
};
export type {
  AddCatalogPresentationBody,
  AddCatalogVariantBody,
  CatalogAdministrationPresentation,
  CatalogPackagingType,
  CatalogPresentationResponse,
  CatalogProductListResponse,
  CatalogProductResponse,
  CatalogSalesPresentation,
  CatalogVariantResponse,
  CreateCatalogProductBody,
  UpdateCatalogPresentationPricesBody,
};

export type CatalogFailure =
  | { kind: "forbidden" }
  | { kind: "unauthenticated" }
  | { kind: "invalid" }
  | { kind: "conflict" }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type CatalogResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: CatalogFailure };

type Parseable<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
};

const JSON_HEADERS = { "Content-Type": "application/json" };

async function catalogRequest<T>(
  base: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PATCH";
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
      response.close();
      return { ok: false, failure: { kind: "not-found" } };
    }
    if (response.status === 409) {
      response.close();
      return { ok: false, failure: { kind: "conflict" } };
    }
    if (response.status === 400) {
      response.close();
      return { ok: false, failure: { kind: "invalid" } };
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

export function listCatalogProducts(base: string) {
  return catalogRequest<CatalogProductListResponse>(base, "/api/catalog/products", {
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

export function addCatalogVariant(base: string, productId: string, body: AddCatalogVariantBody) {
  return catalogRequest<CatalogVariantResponse>(
    base,
    `/api/catalog/products/${encodeURIComponent(productId)}/variants`,
    { method: "POST", body, schema: CatalogVariantResponseSchema, expectedStatus: 201 },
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
