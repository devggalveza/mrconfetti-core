import {
  listCatalogProducts,
  type CatalogFailure,
  type CatalogPresentationResponse,
  type CatalogProductResponse,
  type CatalogVariantResponse,
} from "./catalog-api";
import {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPresentationParamsSchema,
  InventoryStockResponseSchema,
  RecordInventoryMovementBodySchema,
  type InventoryAdjustmentDirection,
  type InventoryErrorResponse,
  type InventoryMovementKind,
  type InventoryMovementResponse,
  type InventoryStockResponse,
  type RecordInventoryMovementBody,
} from "./inventory-contracts";
import { openTimedRequest } from "./server-api";

export {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPresentationParamsSchema,
  InventoryStockResponseSchema,
  RecordInventoryMovementBodySchema,
};
export type {
  InventoryAdjustmentDirection,
  InventoryErrorResponse,
  InventoryMovementKind,
  InventoryMovementResponse,
  InventoryStockResponse,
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

export type InventoryStockEntry = {
  product: CatalogProductResponse;
  variant: CatalogVariantResponse;
  presentation: CatalogPresentationResponse;
  stock: InventoryResult<InventoryStockResponse> | null;
};

export type InventoryOverviewCallbacks = {
  onCatalog?: (entries: InventoryStockEntry[]) => void;
  onStock?: (entry: InventoryStockEntry) => void;
  isCurrent?: () => boolean;
};

export type InventoryPresentationContext = {
  productName: string;
  variant: CatalogVariantResponse;
  presentation: CatalogPresentationResponse;
};

const STOCK_CONCURRENCY_LIMIT = 4;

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

function mapCatalogFailure(failure: CatalogFailure): InventoryFailure {
  if (failure.kind === "unauthenticated") {
    return { kind: "unauthenticated" };
  }
  if (failure.kind === "forbidden") {
    return { kind: "forbidden" };
  }
  if (failure.kind === "not-found") {
    return { kind: "not-found" };
  }
  if (failure.kind === "invalid") {
    return { kind: "invalid", message: null };
  }
  if (failure.kind === "conflict") {
    return { kind: "conflict", message: null };
  }
  return { kind: "unavailable" };
}

export function getInventoryStock(base: string, presentationId: string) {
  return inventoryRequest<InventoryStockResponse>(
    base,
    `/api/inventory/presentations/${encodeURIComponent(presentationId)}/stock`,
    { method: "GET", schema: InventoryStockResponseSchema, expectedStatus: 200 },
  );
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

export async function loadInventoryOverview(
  base: string,
  callbacks: InventoryOverviewCallbacks = {},
): Promise<InventoryResult<InventoryStockEntry[]>> {
  const isCurrent = callbacks.isCurrent ?? (() => true);
  const catalogResult = await listCatalogProducts(base);
  if (!isCurrent()) {
    return { ok: true, data: [] };
  }
  if (!catalogResult.ok) {
    return { ok: false, failure: mapCatalogFailure(catalogResult.failure) };
  }
  const rows: {
    product: CatalogProductResponse;
    variant: CatalogVariantResponse;
    presentation: CatalogPresentationResponse;
  }[] = [];
  for (const product of catalogResult.data) {
    for (const variant of product.variants) {
      for (const presentation of variant.presentations) {
        rows.push({ product, variant, presentation });
      }
    }
  }
  callbacks.onCatalog?.(rows.map((row) => ({ ...row, stock: null })));
  if (rows.length === 0) {
    return { ok: true, data: [] };
  }
  const stockResults: (InventoryResult<InventoryStockResponse> | null)[] = rows.map(() => null);
  let cursor = 0;
  let blockedFailure: InventoryFailure | null = null;
  async function stockWorker() {
    while (blockedFailure === null && isCurrent()) {
      const index = cursor;
      cursor += 1;
      if (index >= rows.length) {
        return;
      }
      const row = rows[index];
      if (!row) {
        return;
      }
      const result = await getInventoryStock(base, row.presentation.id);
      if (!isCurrent()) {
        return;
      }
      if (
        !result.ok &&
        (result.failure.kind === "unauthenticated" || result.failure.kind === "forbidden")
      ) {
        if (blockedFailure === null) {
          blockedFailure = result.failure;
        }
        return;
      }
      stockResults[index] = result;
      callbacks.onStock?.({ ...row, stock: result });
    }
  }
  const workerCount = Math.min(STOCK_CONCURRENCY_LIMIT, rows.length);
  await Promise.all(Array.from({ length: workerCount }, () => stockWorker()));
  if (!isCurrent()) {
    return { ok: true, data: [] };
  }
  if (blockedFailure !== null) {
    return { ok: false, failure: blockedFailure };
  }
  const data: InventoryStockEntry[] = rows.map((row, index) => ({
    ...row,
    stock: stockResults[index] ?? null,
  }));
  return { ok: true, data };
}

export function findPresentationContext(
  products: CatalogProductResponse[],
  presentationId: string,
): InventoryPresentationContext | null {
  for (const product of products) {
    for (const variant of product.variants) {
      const presentation = variant.presentations.find((item) => item.id === presentationId);
      if (presentation) {
        return { productName: product.name, variant, presentation };
      }
    }
  }
  return null;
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
  size: string | null;
  color: string | null;
  design: string | null;
  material: string | null;
}): string {
  const attributes = [
    variant.size ? `Talla: ${variant.size}` : null,
    variant.color ? `Color: ${variant.color}` : null,
    variant.design ? `Diseño: ${variant.design}` : null,
    variant.material ? `Material: ${variant.material}` : null,
  ].filter((item): item is string => item !== null);
  return attributes.length > 0 ? attributes.join(" · ") : "Variante sin atributos";
}

export function packagingTypeLabel(packagingType: "closed_packaging" | "loose_units"): string {
  return packagingType === "closed_packaging" ? "Empaque cerrado" : "Unidades sueltas";
}
