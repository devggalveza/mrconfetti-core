import { describe, expect, it } from "vitest";

import {
  CatalogQueryError,
  catalogListQueryOptions,
  catalogProductQueryOptions,
  catalogQueryFailure,
  catalogQueryKeys,
  createCatalogQueryClient,
} from "../../../apps/manager/src/lib/catalog-queries";

describe("catalog queries", () => {
  it("normalizes list filters and isolates search, archive, size and cursor keys", () => {
    const base = catalogQueryKeys.list();

    expect(base).toEqual([
      "catalog",
      "list",
      {
        query: null,
        includeArchived: false,
        categoryId: null,
        tagId: null,
        uncategorized: false,
        limit: null,
        after: null,
      },
    ]);
    expect(
      catalogQueryKeys.list({ query: "   ", includeArchived: false, after: "" }),
    ).toEqual(base);
    expect(catalogQueryKeys.list({ query: "  globo  " })).toEqual(
      catalogQueryKeys.list({ query: "globo" }),
    );

    const variants = [
      catalogQueryKeys.list({ query: "globo" }),
      catalogQueryKeys.list({ includeArchived: true }),
      catalogQueryKeys.list({ categoryId: "cat-1" }),
      catalogQueryKeys.list({ tagId: "tag-1" }),
      catalogQueryKeys.list({ uncategorized: true }),
      catalogQueryKeys.list({ limit: 21 }),
      catalogQueryKeys.list({ after: "product-1" }),
    ];
    expect(new Set(variants.map((key) => JSON.stringify(key))).size).toBe(variants.length);
    expect(JSON.stringify(base)).not.toBe(JSON.stringify(variants[0]));
  });

  it("scopes detail keys by product and separates them from list keys", () => {
    const first = catalogQueryKeys.product("product-1");
    const second = catalogQueryKeys.product("product-2");

    expect(first).toEqual(["catalog", "product", "product-1"]);
    expect(first).not.toEqual(second);
    expect(first).not.toEqual(catalogQueryKeys.list());
    expect(catalogQueryKeys.lists()).toEqual(["catalog", "list"]);
    expect(catalogQueryKeys.all()).toEqual(["catalog"]);
  });

  it("builds query options with normalized keys and maps failures", () => {
    const listOptions = catalogListQueryOptions({
      query: " globo ",
      includeArchived: true,
      categoryId: "cat-1",
      tagId: "tag-1",
      uncategorized: false,
      limit: 11,
      after: "product-1",
    });
    const productOptions = catalogProductQueryOptions("product-1");

    expect(listOptions.queryKey).toEqual(
      catalogQueryKeys.list({
        query: "globo",
        includeArchived: true,
        categoryId: "cat-1",
        tagId: "tag-1",
        uncategorized: false,
        limit: 11,
        after: "product-1",
      }),
    );
    expect(productOptions.queryKey).toEqual(catalogQueryKeys.product("product-1"));
    expect(catalogQueryFailure(new CatalogQueryError({ kind: "forbidden" }))).toEqual({
      kind: "forbidden",
    });
    expect(catalogQueryFailure(new Error("network"))).toEqual({ kind: "unavailable" });
  });

  it("creates isolated query clients with no automatic retries", () => {
    const first = createCatalogQueryClient();
    const second = createCatalogQueryClient();
    const key = catalogQueryKeys.product("product-1");

    first.setQueryData(key, { id: "product-1" });

    expect(first.getQueryData(key)).toEqual({ id: "product-1" });
    expect(second.getQueryData(key)).toBeUndefined();
    expect(first.getDefaultOptions().queries?.retry).toBe(false);
    expect(first.getDefaultOptions().queries?.networkMode).toBe("always");
    expect(first.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false);
    expect(first.getDefaultOptions().mutations?.retry).toBe(false);
    expect(first.getDefaultOptions().mutations?.gcTime).toBe(0);
  });

  it("runs catalog reads once through the query client when the API fails", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ message: "Temporary failure" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    try {
      const client = createCatalogQueryClient();
      await expect(
        client.fetchQuery(catalogProductQueryOptions("product-1")),
      ).rejects.toBeInstanceOf(CatalogQueryError);
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
