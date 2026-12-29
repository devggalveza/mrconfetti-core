import { describe, expect, it } from "vitest";

import {
  CatalogCategoryRefSchema,
  CatalogCategorySchema,
  CatalogProductResponseSchema,
  CatalogTagRefSchema,
  CatalogTagSchema,
  CatalogTagBodySchema,
  CreateCatalogCategoryBodySchema,
  CreateCatalogProductBodySchema,
  ListCatalogQuerySchema,
  ListClassificationQuerySchema,
  UpdateCatalogCategoryBodySchema,
  UpdateCatalogProductBodySchema,
  classificationRoutes,
  createOpenApiDocument,
  openApiDocument,
} from "@mrconfetti-core/api";

const CATEGORY_ID = "11111111-1111-4111-8111-111111111111";
const PARENT_ID = "22222222-2222-4222-8222-222222222222";
const TAG_ID = "33333333-3333-4333-8333-333333333333";
const PRODUCT_ID = "44444444-4444-4444-8444-444444444444";
const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;

const TAG_REF = { id: TAG_ID, name: "Oferta", archivedAt: null } as const;
const CATEGORY_REF = {
  id: CATEGORY_ID,
  name: "Globos",
  archivedAt: 1200,
  parent: { id: PARENT_ID, name: "Fiesta", archivedAt: null },
} as const;
const TAG = { ...TAG_REF, productCount: 4 } as const;
const CATEGORY = {
  id: CATEGORY_ID,
  name: "Globos",
  archivedAt: null,
  parentId: PARENT_ID,
  sortOrder: 2,
  productCount: 3,
} as const;

const PRODUCT_BASE = {
  id: PRODUCT_ID,
  name: "Globo",
  variantAttributes: [],
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
  variants: [],
} as const;

describe("catalog classification response schemas", () => {
  it("accepts tag references and categories with an optional parent reference", () => {
    expect(CatalogTagRefSchema.parse(TAG_REF)).toEqual(TAG_REF);
    expect(CatalogCategoryRefSchema.parse(CATEGORY_REF)).toEqual(CATEGORY_REF);
    expect(CatalogCategoryRefSchema.parse({ ...CATEGORY_REF, parent: null })).toEqual({
      ...CATEGORY_REF,
      parent: null,
    });
    expect(CatalogTagRefSchema.safeParse({ ...TAG_REF, productCount: 1 }).success).toBe(false);
    expect(CatalogCategoryRefSchema.safeParse({ ...CATEGORY_REF, parent: undefined }).success).toBe(
      false,
    );
    expect(CatalogTagRefSchema.safeParse({ ...TAG_REF, name: "" }).success).toBe(false);
    expect(CatalogTagRefSchema.safeParse({ ...TAG_REF, archivedAt: -1 }).success).toBe(false);
  });

  it("extends tags and categories with counts and category metadata", () => {
    expect(CatalogTagSchema.parse(TAG)).toEqual(TAG);
    expect(CatalogCategorySchema.parse(CATEGORY)).toEqual(CATEGORY);
    expect(CatalogCategorySchema.parse({ ...CATEGORY, parentId: null })).toEqual({
      ...CATEGORY,
      parentId: null,
    });
    expect(CatalogTagSchema.safeParse({ ...TAG, productCount: -1 }).success).toBe(false);
    expect(CatalogTagSchema.safeParse({ ...TAG, productCount: MAX_SAFE_INTEGER }).success).toBe(
      true,
    );
    expect(CatalogTagSchema.safeParse({ ...TAG, extra: true }).success).toBe(false);
    expect(CatalogCategorySchema.safeParse({ ...CATEGORY, sortOrder: -1 }).success).toBe(false);
    expect(CatalogCategorySchema.safeParse({ ...CATEGORY, productCount: -1 }).success).toBe(false);
    expect(CatalogCategorySchema.safeParse({ ...CATEGORY, parentId: "" }).success).toBe(false);
    expect(CatalogCategorySchema.safeParse({ ...CATEGORY, parent: null }).success).toBe(false);
  });

  it("returns classification on products while still accepting legacy responses", () => {
    const product = {
      ...PRODUCT_BASE,
      category: CATEGORY_REF,
      tags: [TAG_REF],
    };
    expect(CatalogProductResponseSchema.parse(product)).toEqual(product);
    expect(CatalogProductResponseSchema.parse(PRODUCT_BASE)).toEqual(PRODUCT_BASE);
    expect(
      CatalogProductResponseSchema.parse({
        ...PRODUCT_BASE,
        category: null,
        tags: [],
      }),
    ).toEqual({ ...PRODUCT_BASE, category: null, tags: [] });
    expect(
      CatalogProductResponseSchema.parse({
        ...PRODUCT_BASE,
        category: null,
      }),
    ).toEqual({ ...PRODUCT_BASE, category: null });
    expect(
      CatalogProductResponseSchema.safeParse({
        ...PRODUCT_BASE,
        category: { id: CATEGORY_ID, name: "Globos", archivedAt: null },
      }).success,
    ).toBe(false);
    expect(
      CatalogProductResponseSchema.safeParse({ ...PRODUCT_BASE, tags: TAG_REF }).success,
    ).toBe(false);
  });
});

describe("catalog classification request schemas", () => {
  it("validates category creation bodies", () => {
    expect(CreateCatalogCategoryBodySchema.parse({ name: "  Globos  " })).toEqual({
      name: "Globos",
    });
    expect(
      CreateCatalogCategoryBodySchema.parse({
        name: " Globos ",
        parentId: PARENT_ID,
        sortOrder: 0,
      }),
    ).toEqual({ name: "Globos", parentId: PARENT_ID, sortOrder: 0 });
    expect(
      CreateCatalogCategoryBodySchema.parse({ name: "Globos", parentId: null }),
    ).toEqual({ name: "Globos", parentId: null });
    for (const body of [
      {},
      { name: "   " },
      { name: "Globos", parentId: "" },
      { name: "Globos", sortOrder: -1 },
      { name: "Globos", sortOrder: 1.5 },
    ]) {
      expect(CreateCatalogCategoryBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("requires category updates to change at least one field", () => {
    expect(UpdateCatalogCategoryBodySchema.parse({ name: "  Globos  " })).toEqual({
      name: "Globos",
    });
    expect(UpdateCatalogCategoryBodySchema.parse({ parentId: null })).toEqual({ parentId: null });
    expect(UpdateCatalogCategoryBodySchema.parse({ sortOrder: 3 })).toEqual({ sortOrder: 3 });
    for (const body of [
      {},
      { name: "   " },
      { parentId: "" },
      { sortOrder: -1 },
      { sortOrder: 1.5 },
    ]) {
      expect(UpdateCatalogCategoryBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("validates tag bodies", () => {
    expect(CatalogTagBodySchema.parse({ name: "  Oferta  " })).toEqual({ name: "Oferta" });
    for (const body of [{}, { name: "   " }, { name: 5 }, { name: "Oferta", extra: true }]) {
      expect(CatalogTagBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("accepts classification fields on product creation and partial edits", () => {
    expect(
      CreateCatalogProductBodySchema.parse({
        name: " Globo ",
        categoryId: CATEGORY_ID,
        tagIds: [TAG_ID],
      }),
    ).toEqual({ name: "Globo", categoryId: CATEGORY_ID, tagIds: [TAG_ID] });
    expect(
      CreateCatalogProductBodySchema.parse({ name: "Globo", categoryId: null, tagIds: [] }),
    ).toEqual({ name: "Globo", categoryId: null, tagIds: [] });
    expect(
      CreateCatalogProductBodySchema.safeParse({ name: "Globo", categoryId: "" }).success,
    ).toBe(false);
    expect(
      CreateCatalogProductBodySchema.safeParse({ name: "Globo", tagIds: [""] }).success,
    ).toBe(false);
    expect(
      CreateCatalogProductBodySchema.safeParse({ name: "Globo", tagIds: "tag" }).success,
    ).toBe(false);

    expect(UpdateCatalogProductBodySchema.parse({ categoryId: null })).toEqual({
      categoryId: null,
    });
    expect(UpdateCatalogProductBodySchema.parse({ tagIds: [] })).toEqual({ tagIds: [] });
    expect(UpdateCatalogProductBodySchema.parse({ name: "  Globo  " })).toEqual({
      name: "Globo",
    });
    expect(
      UpdateCatalogProductBodySchema.parse({ name: "Globo", categoryId: CATEGORY_ID, tagIds: [TAG_ID] }),
    ).toEqual({ name: "Globo", categoryId: CATEGORY_ID, tagIds: [TAG_ID] });
    for (const body of [
      {},
      { name: "   " },
      { categoryId: "" },
      { tagIds: [""] },
      { tagIds: "tag" },
    ]) {
      expect(UpdateCatalogProductBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("validates classification filters on product and classification listings", () => {
    expect(
      ListCatalogQuerySchema.parse({
        categoryId: CATEGORY_ID,
        tagId: TAG_ID,
        uncategorized: "true",
      }),
    ).toEqual({ categoryId: CATEGORY_ID, tagId: TAG_ID, uncategorized: true });
    expect(ListCatalogQuerySchema.parse({ uncategorized: "false" })).toEqual({
      uncategorized: false,
    });
    for (const invalid of [
      { categoryId: "" },
      { tagId: "" },
      { uncategorized: "maybe" },
    ]) {
      expect(ListCatalogQuerySchema.safeParse(invalid).success).toBe(false);
    }

    expect(ListClassificationQuerySchema.parse({})).toEqual({});
    expect(
      ListClassificationQuerySchema.parse({ query: "  Globos  ", includeArchived: "true" }),
    ).toEqual({ query: "Globos", includeArchived: true });
    expect(ListClassificationQuerySchema.parse({ includeArchived: "false" })).toEqual({
      includeArchived: false,
    });
    for (const invalid of [{ query: "q".repeat(101) }, { includeArchived: "maybe" }]) {
      expect(ListClassificationQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("catalog classification routes", () => {
  const routeCases = [
    ["listCategories", "get", "/api/catalog/categories", 200],
    ["createCategory", "post", "/api/catalog/categories", 201],
    ["getCategory", "get", "/api/catalog/categories/{categoryId}", 200],
    ["updateCategory", "patch", "/api/catalog/categories/{categoryId}", 200],
    ["archiveCategory", "post", "/api/catalog/categories/{categoryId}/archive", 200],
    ["unarchiveCategory", "post", "/api/catalog/categories/{categoryId}/unarchive", 200],
    ["listTags", "get", "/api/catalog/tags", 200],
    ["createTag", "post", "/api/catalog/tags", 201],
    ["updateTag", "patch", "/api/catalog/tags/{tagId}", 200],
    ["archiveTag", "post", "/api/catalog/tags/{tagId}/archive", 200],
    ["unarchiveTag", "post", "/api/catalog/tags/{tagId}/unarchive", 200],
  ] as const;

  it.each(routeCases)(
    "defines the plain authenticated %s route",
    (name, method, path, status) => {
      const contract = classificationRoutes[name] as {
        method: string;
        path: string;
        tags: string[];
        security: unknown;
        responses: Record<number, { description: string }>;
      };
      expect(contract.method).toBe(method);
      expect(contract.path).toBe(path);
      expect(contract.tags).toEqual(["Catalog"]);
      expect(contract.security).toEqual([{ bearerAuth: [] }]);
      expect(contract.responses[status]?.description).toEqual(expect.any(String));
      expect(contract.responses[400]).toBeDefined();
      expect(contract.responses[401]).toBeDefined();
      expect(contract.responses[403]).toBeDefined();
      expect(contract.responses[409]).toBeDefined();
      expect("getRoutingPath" in contract).toBe(false);
    },
  );

  it("wires the classification request and response schemas", () => {
    expect(classificationRoutes.listCategories.request.query).toBe(ListClassificationQuerySchema);
    expect(classificationRoutes.listTags.request.query).toBe(ListClassificationQuerySchema);
    expect(classificationRoutes.createCategory.request.body.content["application/json"].schema).toBe(
      CreateCatalogCategoryBodySchema,
    );
    expect(classificationRoutes.updateCategory.request.body.content["application/json"].schema).toBe(
      UpdateCatalogCategoryBodySchema,
    );
    expect(classificationRoutes.createTag.request.body.content["application/json"].schema).toBe(
      CatalogTagBodySchema,
    );
    expect(classificationRoutes.updateTag.request.body.content["application/json"].schema).toBe(
      CatalogTagBodySchema,
    );
    expect(classificationRoutes.getCategory.responses[200].content["application/json"].schema).toBe(
      CatalogCategorySchema,
    );
    expect(classificationRoutes.listCategories.responses[200].content["application/json"].schema).toBeDefined();
    expect(classificationRoutes.listTags.responses[200].content["application/json"].schema).toBeDefined();
    expect(classificationRoutes.updateTag.responses[200].content["application/json"].schema).toBe(
      CatalogTagSchema,
    );
  });

  it("publishes classification paths, parameters and components in OpenAPI", () => {
    const document = createOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<
        string,
        {
          tags: string[];
          security: unknown;
          parameters?: Array<{ name: string; in: string; schema: Record<string, unknown> }>;
        }
      >
    >;
    for (const [, method, path] of routeCases) {
      const operation = paths[path]?.[method];
      expect(operation?.tags).toEqual(["Catalog"]);
      expect(operation?.security).toEqual([{ bearerAuth: [] }]);
    }
    for (const path of ["/api/catalog/categories", "/api/catalog/tags"]) {
      const parameters = paths[path]?.get?.parameters ?? [];
      expect(parameters.find((parameter) => parameter.name === "query")?.schema).toEqual({
        type: "string",
        maxLength: 100,
      });
      expect(parameters.find((parameter) => parameter.name === "includeArchived")?.schema).toEqual({
        type: "boolean",
      });
    }
    const categoryParameters = paths["/api/catalog/categories/{categoryId}"]?.get?.parameters ?? [];
    expect(categoryParameters.find((parameter) => parameter.name === "categoryId")).toMatchObject({
      in: "path",
      schema: { type: "string", minLength: 1 },
    });
    const tagParameters = paths["/api/catalog/tags/{tagId}"]?.patch?.parameters ?? [];
    expect(tagParameters.find((parameter) => parameter.name === "tagId")).toMatchObject({
      in: "path",
      schema: { type: "string", minLength: 1 },
    });

    const schemas = document.components.schemas as unknown as Record<
      string,
      {
        properties?: Record<string, unknown>;
        required?: string[];
        items?: unknown;
        minProperties?: number;
      }
    >;
    expect(schemas.CatalogTagRef?.required).toEqual(["id", "name", "archivedAt"]);
    expect(schemas.CatalogCategoryRef?.required).toEqual([
      "id",
      "name",
      "archivedAt",
      "parent",
    ]);
    expect(schemas.CatalogTag?.required).toEqual(["id", "name", "archivedAt", "productCount"]);
    expect(schemas.CatalogCategory?.required).toEqual([
      "id",
      "name",
      "archivedAt",
      "parentId",
      "sortOrder",
      "productCount",
    ]);
    expect(schemas.CatalogTagListResponse).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/CatalogTag" },
    });
    expect(schemas.CatalogCategoryListResponse).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/CatalogCategory" },
    });
    expect(schemas.CreateCatalogCategoryRequest).toMatchObject({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
        parentId: { type: ["string", "null"], minLength: 1 },
        sortOrder: { type: "integer", minimum: 0 },
      },
    });
    expect(schemas.UpdateCatalogCategoryRequest).toMatchObject({
      type: "object",
      minProperties: 1,
    });
    expect(schemas.CatalogTagRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: { name: { type: "string", minLength: 1 } },
    });

    for (const name of ["CatalogSalesProduct", "CatalogAdministrationProduct"]) {
      expect(schemas[name]?.properties).toHaveProperty("category");
      expect(schemas[name]?.properties).toHaveProperty("tags");
      expect(schemas[name]?.required).not.toContain("category");
      expect(schemas[name]?.required).not.toContain("tags");
    }
    expect(schemas.CreateCatalogProductRequest?.properties).toMatchObject({
      categoryId: { type: ["string", "null"], minLength: 1 },
      tagIds: { type: "array", items: { type: "string", minLength: 1 } },
    });
    expect(schemas.UpdateCatalogProductRequest?.properties).toMatchObject({
      name: { type: "string", minLength: 1 },
      categoryId: { type: ["string", "null"], minLength: 1 },
      tagIds: { type: "array", items: { type: "string", minLength: 1 } },
    });
    expect(schemas.UpdateCatalogProductRequest?.minProperties).toBe(1);
    expect(schemas.UpdateCatalogProductRequest?.required).toBeUndefined();

    const productParameters =
      paths["/api/catalog/products"]?.get?.parameters ??
      [];
    for (const [name, schema] of [
      ["categoryId", { type: "string", minLength: 1 }],
      ["tagId", { type: "string", minLength: 1 }],
      ["uncategorized", { type: "boolean" }],
    ] as const) {
      expect(productParameters.find((parameter) => parameter.name === name)?.schema).toEqual(
        schema,
      );
    }
    expect(openApiDocument).toEqual(document);
  });
});
