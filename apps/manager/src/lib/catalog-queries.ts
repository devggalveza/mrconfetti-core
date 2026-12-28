import { QueryClient, queryOptions } from "@tanstack/react-query";
import {
  getCatalogProduct,
  listCatalogProducts,
  type CatalogFailure,
  type CatalogListFilters,
  type CatalogProductListResponse,
  type CatalogProductResponse,
} from "./catalog-api";
import { API_BASE } from "./server-api";

export const catalogQueryKeys = {
  all: () => ["catalog"] as const,
  lists: () => ["catalog", "list"] as const,
  list: (filters: CatalogListFilters = {}) => {
    const query = filters.query?.trim() ?? "";
    const after = filters.after ?? "";
    return [
      "catalog",
      "list",
      {
        query: query.length > 0 ? query : null,
        includeArchived: filters.includeArchived === true,
        categoryId: filters.categoryId ?? null,
        tagId: filters.tagId ?? null,
        uncategorized: filters.uncategorized === true,
        limit: filters.limit ?? null,
        after: after.length > 0 ? after : null,
      },
    ] as const;
  },
  product: (productId: string) => ["catalog", "product", productId] as const,
};

export const catalogMutationKeys = {
  createProduct: () => ["catalog", "mutation", "create-product"] as const,
};

export class CatalogQueryError extends Error {
  readonly failure: CatalogFailure;

  constructor(failure: CatalogFailure) {
    super(failure.kind);
    this.name = "CatalogQueryError";
    this.failure = failure;
  }
}

export function catalogQueryFailure(error: unknown): CatalogFailure {
  if (error instanceof CatalogQueryError) {
    return error.failure;
  }
  return { kind: "unavailable" };
}

const inFlightQueries = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

function inFlightFor(client: QueryClient): Map<string, Promise<unknown>> {
  const existing = inFlightQueries.get(client);
  if (existing) {
    return existing;
  }
  const created = new Map<string, Promise<unknown>>();
  inFlightQueries.set(client, created);
  return created;
}

function shareInFlight<T>(
  client: QueryClient | undefined,
  queryKey: readonly unknown[],
  start: () => Promise<T>,
): Promise<T> {
  if (!client || client.getQueryData(queryKey) !== undefined) {
    return start();
  }
  const key = JSON.stringify(queryKey);
  const inFlight = inFlightFor(client);
  const existing = inFlight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  let promise: Promise<T>;
  promise = start().finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });
  inFlight.set(key, promise);
  return promise;
}

export function catalogListQueryOptions(
  filters: CatalogListFilters = {},
  client?: QueryClient,
) {
  const queryKey = catalogQueryKeys.list(filters);
  return queryOptions({
    queryKey,
    queryFn: () =>
      shareInFlight(client, queryKey, async (): Promise<CatalogProductListResponse> => {
        if (!API_BASE) {
          throw new CatalogQueryError({ kind: "unavailable" });
        }
        const result = await listCatalogProducts(API_BASE, filters);
        if (!result.ok) {
          throw new CatalogQueryError(result.failure);
        }
        return result.data;
      }),
  });
}

export function catalogProductQueryOptions(productId: string, client?: QueryClient) {
  const queryKey = catalogQueryKeys.product(productId);
  return queryOptions({
    queryKey,
    queryFn: () =>
      shareInFlight(client, queryKey, async (): Promise<CatalogProductResponse> => {
        if (!API_BASE) {
          throw new CatalogQueryError({ kind: "unavailable" });
        }
        const result = await getCatalogProduct(API_BASE, productId);
        if (!result.ok) {
          throw new CatalogQueryError(result.failure);
        }
        return result.data;
      }),
  });
}

export function createCatalogQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        networkMode: "always",
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
        networkMode: "always",
        gcTime: 0,
      },
    },
  });
}
