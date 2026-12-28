import { describe, expect, it } from "vitest";

import {
  CatalogMutationError,
  catalogMutationFailure,
  catalogMutations,
  executeCatalogMutation,
} from "../../../apps/manager/src/lib/catalog-mutations";

const productResponse = {
  id: "product-1",
  name: "Globo metálico",
  variantAttributes: [],
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
  variants: [],
};

describe("catalog mutations", () => {
  it("gives every catalog write a distinct mutation key", () => {
    const keys = Object.values(catalogMutations).map((mutation) =>
      JSON.stringify(mutation.key),
    );

    expect(keys.every((key) => key.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("executes a catalog mutation through the existing API client", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Array<{ url: string; method: string; body: string | null }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : null,
      });
      return new Response(JSON.stringify(productResponse), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    try {
      const result = await executeCatalogMutation(
        "http://api.test",
        catalogMutations.updateProduct,
        { productId: "product-1", body: { name: "Globo premium" } },
      );

      expect(result.id).toBe("product-1");
      expect(requests).toEqual([
        {
          url: "http://api.test/api/catalog/products/product-1",
          method: "PATCH",
          body: JSON.stringify({ name: "Globo premium" }),
        },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("throws typed failures and rejects a missing API base", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: "Catalog product is archived" }), {
        status: 409,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    try {
      await expect(
        executeCatalogMutation("http://api.test", catalogMutations.updateProduct, {
          productId: "product-1",
          body: { name: "Globo premium" },
        }),
      ).rejects.toMatchObject({
        name: "CatalogMutationError",
        failure: { kind: "conflict", message: "Catalog product is archived" },
      });
      await expect(
        executeCatalogMutation("", catalogMutations.updateProduct, {
          productId: "product-1",
          body: { name: "Globo premium" },
        }),
      ).rejects.toBeInstanceOf(CatalogMutationError);
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(catalogMutationFailure(new CatalogMutationError({ kind: "forbidden" }))).toEqual({
      kind: "forbidden",
    });
    expect(catalogMutationFailure(new Error("network"))).toEqual({ kind: "unavailable" });
  });
});
