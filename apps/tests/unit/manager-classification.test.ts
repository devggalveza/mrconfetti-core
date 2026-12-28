import { describe, expect, it } from "vitest";

import {
  ClassificationMutationError,
  classificationMutationFailure,
  classificationQueryFailure,
  classificationQueryKeys,
  createClassificationTag,
  listClassificationCategories,
  setClassificationArchived,
} from "../../../apps/manager/src/lib/catalog-classification";
import {
  buildCategoryForest,
  categoryParentOptions,
  classificationConflictCopy,
  paginateClassification,
} from "../../../apps/manager/src/lib/catalog-classification-model";

const categories = [
  {
    id: "cat-2",
    name: "Niños",
    parentId: "cat-1",
    sortOrder: 2,
    productCount: 1,
    archivedAt: null,
  },
  {
    id: "cat-1",
    name: "Fiestas",
    parentId: null,
    sortOrder: 2,
    productCount: 3,
    archivedAt: null,
  },
  {
    id: "cat-3",
    name: "Globos",
    parentId: "cat-1",
    sortOrder: 1,
    productCount: 2,
    archivedAt: null,
  },
  {
    id: "cat-4",
    name: "Repuestos",
    parentId: null,
    sortOrder: 1,
    productCount: 0,
    archivedAt: null,
  },
  {
    id: "cat-5",
    name: "Huérfana",
    parentId: "missing",
    sortOrder: 0,
    productCount: 0,
    archivedAt: null,
  },
  {
    id: "cat-6",
    name: "Archivada",
    parentId: null,
    sortOrder: 3,
    productCount: 1,
    archivedAt: 1500,
  },
];

describe("classification admin model", () => {
  it("builds a deterministic two-level forest and keeps orphans visible as roots", () => {
    const forest = buildCategoryForest(categories);

    expect(forest.map((node) => node.category.id)).toEqual([
      "cat-5",
      "cat-4",
      "cat-1",
      "cat-6",
    ]);
    expect(forest.find((node) => node.category.id === "cat-1")?.children.map((item) => item.id)).toEqual([
      "cat-3",
      "cat-2",
    ]);
    expect(forest.find((node) => node.category.id === "cat-5")).toEqual({
      category: categories[4],
      children: [],
    });
  });

  it("treats self-referencing categories as roots without losing data", () => {
    const forest = buildCategoryForest([
      {
        id: "cat-self",
        name: "Ciclo",
        parentId: "cat-self",
        sortOrder: 0,
        productCount: 0,
        archivedAt: null,
      },
    ]);

    expect(forest.map((node) => node.category.id)).toEqual(["cat-self"]);
    expect(forest[0]?.children).toEqual([]);
  });

  it("offers only other active top-level categories as parents", () => {
    const options = categoryParentOptions(categories, "cat-1");

    expect(options.map((item) => item.id)).toEqual(["cat-4"]);
    expect(categoryParentOptions(categories).map((item) => item.id)).toEqual([
      "cat-4",
      "cat-1",
    ]);
  });

  it("paginates classification items locally and clamps stale pages", () => {
    const items = ["a", "b", "c", "d", "e"];

    expect(paginateClassification(items, 1, 2)).toEqual({
      items: ["a", "b"],
      page: 1,
      pageSize: 2,
      totalItems: 5,
      totalPages: 3,
      hasPrevious: false,
      hasNext: true,
    });
    expect(paginateClassification(items, 2, 2).items).toEqual(["c", "d"]);
    expect(paginateClassification(items, 99, 2)).toMatchObject({
      items: ["e"],
      page: 3,
      hasPrevious: true,
      hasNext: false,
    });
    expect(paginateClassification(items, 0, 2).page).toBe(1);
    expect(paginateClassification([], 4, 20)).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      totalItems: 0,
      totalPages: 1,
      hasPrevious: false,
      hasNext: false,
    });
  });

  it("maps classification conflicts to actionable Spanish copy", () => {
    expect(classificationConflictCopy("Catalog category name already exists for parent")).toBe(
      "Ya existe un registro con ese nombre.",
    );
    expect(classificationConflictCopy("Catalog tag name already exists")).toBe(
      "Ya existe un registro con ese nombre.",
    );
    expect(classificationConflictCopy("Catalog category with children cannot be archived")).toBe(
      "No se puede archivar porque tiene subcategorías.",
    );
    expect(
      classificationConflictCopy("Catalog category with active products cannot be archived"),
    ).toBe("No se puede archivar porque tiene productos activos.");
    expect(classificationConflictCopy("Catalog category hierarchy cannot contain cycles")).toBe(
      "La categoría padre no es válida.",
    );
    expect(classificationConflictCopy("Catalog category is archived")).toBe(
      "La categoría está archivada y no se puede modificar.",
    );
    expect(classificationConflictCopy("Catalog tag is archived")).toBe(
      "La etiqueta está archivada y no se puede modificar.",
    );
    expect(classificationConflictCopy(null)).toBe(
      "Otro cambio se guardó al mismo tiempo; intentá de nuevo.",
    );
  });
});

describe("classification client", () => {
  it("normalizes classification query keys and isolates archive state", () => {
    const base = classificationQueryKeys.categories();

    expect(base).toEqual([
      "catalog",
      "classification",
      "categories",
      { query: null, includeArchived: false },
    ]);
    expect(
      classificationQueryKeys.categories({ query: "  globos ", includeArchived: true }),
    ).toEqual(
      classificationQueryKeys.categories({ query: "globos", includeArchived: true }),
    );
    expect(classificationQueryKeys.categories({ query: "globos" })).not.toEqual(
      classificationQueryKeys.categories({ query: "globos", includeArchived: true }),
    );
    expect(classificationQueryKeys.tags()).not.toEqual(classificationQueryKeys.categories());
  });

  it("lists categories with query and archive filters through the shared request pattern", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Array<{ url: string; method: string; credentials: RequestCredentials | undefined }> =
      [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
        method: init?.method ?? "GET",
        credentials: init?.credentials,
      });
      return new Response(JSON.stringify(categories), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    try {
      const result = await listClassificationCategories("http://api.test", {
        query: "  fiestas ",
        includeArchived: true,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toEqual(categories);
      }
      expect(requests).toEqual([
        {
          url: "http://api.test/api/catalog/categories?query=fiestas&includeArchived=true",
          method: "GET",
          credentials: "include",
        },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("creates tags with the contract body and maps conflicts", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Array<{ url: string; method: string; body: string | null }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : null,
      });
      if (requests.length === 1) {
        return new Response(
          JSON.stringify({ id: "tag-9", name: "Navidad", archivedAt: null, productCount: 0 }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ message: "Catalog tag name already exists" }), {
        status: 409,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    try {
      const created = await createClassificationTag("http://api.test", { name: "Navidad" });
      const conflict = await createClassificationTag("http://api.test", { name: "Navidad" });

      expect(created).toEqual({
        ok: true,
        data: { id: "tag-9", name: "Navidad", archivedAt: null, productCount: 0 },
      });
      expect(conflict).toEqual({
        ok: false,
        failure: { kind: "conflict", message: "Catalog tag name already exists" },
      });
      expect(requests[0]).toEqual({
        url: "http://api.test/api/catalog/tags",
        method: "POST",
        body: JSON.stringify({ name: "Navidad" }),
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("maps archive calls and typed mutation failures", async () => {
    const originalFetch = globalThis.fetch;
    const requests: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
        method: init?.method ?? "GET",
      });
      return new Response(
        JSON.stringify({ id: "cat-4", name: "Repuestos", archivedAt: 1800, parentId: null, sortOrder: 1, productCount: 0 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    try {
      const archived = await setClassificationArchived("http://api.test", {
        target: "category",
        archived: false,
        id: "cat-4",
      });
      const restored = await setClassificationArchived("http://api.test", {
        target: "category",
        archived: true,
        id: "cat-4",
      });

      expect(archived.ok).toBe(true);
      expect(restored.ok).toBe(true);
      expect(requests).toEqual([
        { url: "http://api.test/api/catalog/categories/cat-4/archive", method: "POST" },
        { url: "http://api.test/api/catalog/categories/cat-4/unarchive", method: "POST" },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(classificationQueryFailure(new Error("network"))).toEqual({ kind: "unavailable" });
    expect(
      classificationMutationFailure(new ClassificationMutationError({ kind: "forbidden" })),
    ).toEqual({ kind: "forbidden" });
    expect(classificationMutationFailure(new Error("network"))).toEqual({ kind: "unavailable" });
  });
});
