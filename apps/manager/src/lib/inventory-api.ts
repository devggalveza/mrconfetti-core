import {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementHistoryEntrySchema,
  InventoryMovementHistoryResponseSchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPackageOpeningResponseSchema,
  InventoryPackagingTypeSchema,
  InventoryPresentationParamsSchema,
  InventoryStockListResponseSchema,
  InventoryStockResponseSchema,
  InventoryVariantAttributeSchema,
  ListInventoryMovementsQuerySchema,
  ListInventoryQuerySchema,
  OpenInventoryPackageBodySchema,
  RecordInventoryMovementBodySchema,
  type InventoryAdjustmentDirection,
  type InventoryErrorResponse,
  type InventoryMovementHistoryEntry,
  type InventoryMovementHistoryResponse,
  type InventoryMovementKind,
  type InventoryMovementResponse,
  type InventoryPackageOpeningResponse,
  type InventoryPackagingType,
  type InventoryStockListResponse,
  type InventoryStockResponse,
  type InventoryVariantAttribute,
  type ListInventoryMovementsQuery,
  type ListInventoryQuery,
  type OpenInventoryPackageBody,
  type RecordInventoryMovementBody,
} from "./inventory-contracts";
import { openTimedRequest } from "./server-api";

export {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementHistoryEntrySchema,
  InventoryMovementHistoryResponseSchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPackageOpeningResponseSchema,
  InventoryPackagingTypeSchema,
  InventoryPresentationParamsSchema,
  InventoryStockListResponseSchema,
  InventoryStockResponseSchema,
  InventoryVariantAttributeSchema,
  ListInventoryMovementsQuerySchema,
  ListInventoryQuerySchema,
  OpenInventoryPackageBodySchema,
  RecordInventoryMovementBodySchema,
};
export type {
  InventoryAdjustmentDirection,
  InventoryErrorResponse,
  InventoryMovementHistoryEntry,
  InventoryMovementHistoryResponse,
  InventoryMovementKind,
  InventoryMovementResponse,
  InventoryPackageOpeningResponse,
  InventoryPackagingType,
  InventoryStockListResponse,
  InventoryStockResponse,
  InventoryVariantAttribute,
  ListInventoryMovementsQuery,
  ListInventoryQuery,
  OpenInventoryPackageBody,
  RecordInventoryMovementBody,
};

export type InventoryFailure =
  | { kind: "forbidden" }
  | { kind: "unauthenticated" }
  | { kind: "invalid"; message: string | null }
  | { kind: "conflict"; message: string | null }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type InventoryResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: InventoryFailure };

type Parseable<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function readErrorMessage(text: string): string | null {
  try {
    const payload: unknown = JSON.parse(text);
    const parsed = InventoryErrorResponseSchema.safeParse(payload);
    return parsed.success ? parsed.data.message : null;
  } catch {
    return null;
  }
}

async function inventoryRequest<T>(
  base: string,
  path: string,
  options: {
    method: "GET" | "POST";
    body?: unknown;
    headers?: Record<string, string>;
    schema: Parseable<T>;
    expectedStatus: number;
  },
): Promise<InventoryResult<T>> {
  try {
    const response = await openTimedRequest(`${base}${path}`, {
      method: options.method,
      credentials: "include",
      cache: options.method === "GET" ? "no-store" : undefined,
      redirect: "error",
      headers: options.headers,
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
    if (response.status === 400) {
      return {
        ok: false,
        failure: { kind: "invalid", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 409) {
      return {
        ok: false,
        failure: { kind: "conflict", message: readErrorMessage(await response.text()) },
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

export type InventoryListFilters = {
  query?: string;
  includeArchived?: boolean;
  limit?: number;
  after?: string;
};

export type InventoryMovementListFilters = {
  limit?: number;
  after?: string;
};

export function listInventoryStock(base: string, filters: InventoryListFilters = {}) {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query !== undefined && query.length > 0) {
    params.set("query", query);
  }
  if (filters.includeArchived === true) {
    params.set("includeArchived", "true");
  }
  if (filters.limit !== undefined) {
    params.set("limit", String(filters.limit));
  }
  if (filters.after !== undefined && filters.after.length > 0) {
    params.set("after", filters.after);
  }
  const search = params.toString();
  const path = search.length > 0 ? `/api/inventory/presentations?${search}` : "/api/inventory/presentations";
  return inventoryRequest<InventoryStockListResponse>(base, path, {
    method: "GET",
    schema: InventoryStockListResponseSchema,
    expectedStatus: 200,
  });
}

export function getInventoryStock(base: string, presentationId: string) {
  return inventoryRequest<InventoryStockResponse>(
    base,
    `/api/inventory/presentations/${encodeURIComponent(presentationId)}/stock`,
    { method: "GET", schema: InventoryStockResponseSchema, expectedStatus: 200 },
  );
}

export function listInventoryMovements(
  base: string,
  presentationId: string,
  filters: InventoryMovementListFilters = {},
) {
  const params = new URLSearchParams();
  if (filters.limit !== undefined) {
    params.set("limit", String(filters.limit));
  }
  if (filters.after !== undefined && filters.after.length > 0) {
    params.set("after", filters.after);
  }
  const search = params.toString();
  const basePath = `/api/inventory/presentations/${encodeURIComponent(presentationId)}/movements`;
  const path = search.length > 0 ? `${basePath}?${search}` : basePath;
  return inventoryRequest<InventoryMovementHistoryResponse>(base, path, {
    method: "GET",
    schema: InventoryMovementHistoryResponseSchema,
    expectedStatus: 200,
  });
}

export function recordInventoryMovement(
  base: string,
  presentationId: string,
  body: RecordInventoryMovementBody,
  idempotencyKey: string,
) {
  return inventoryRequest<InventoryMovementResponse>(
    base,
    `/api/inventory/presentations/${encodeURIComponent(presentationId)}/movements`,
    {
      method: "POST",
      body,
      headers: { ...JSON_HEADERS, "Idempotency-Key": idempotencyKey },
      schema: InventoryMovementResponseSchema,
      expectedStatus: 201,
    },
  );
}

export function openInventoryPackage(
  base: string,
  presentationId: string,
  body: OpenInventoryPackageBody,
  idempotencyKey: string,
) {
  return inventoryRequest<InventoryPackageOpeningResponse>(
    base,
    `/api/inventory/presentations/${encodeURIComponent(presentationId)}/openings`,
    {
      method: "POST",
      body,
      headers: { ...JSON_HEADERS, "Idempotency-Key": idempotencyKey },
      schema: InventoryPackageOpeningResponseSchema,
      expectedStatus: 201,
    },
  );
}

export function parseQuantityInput(value: string): number | null {
  const match = /^\d+$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const quantity = Number(match[0]);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return null;
  }
  return quantity;
}

export function variantLabel(variant: {
  variantAttributes: InventoryVariantAttribute[];
}): string {
  const attributes = variant.variantAttributes.map(({ name, value }) => `${name}: ${value}`);
  return attributes.length > 0 ? attributes.join(" · ") : "Variante sin atributos";
}

export function packagingTypeLabel(packagingType: InventoryPackagingType): string {
  return packagingType === "closed_packaging" ? "Empaque cerrado" : "Unidades sueltas";
}
