import { QueryClient } from "@tanstack/react-query";
import type { CatalogListFilters } from "./catalog-api";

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
