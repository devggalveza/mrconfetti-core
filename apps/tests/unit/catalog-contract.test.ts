import { describe, expect, it } from "vitest";

import {
  AddCatalogPresentationBodySchema,
  CatalogAdministrationPresentationSchema,
  CatalogAdministrationProductSchema,
  CatalogProductResponseSchema,
  CatalogSalesPresentationSchema,
  CatalogSalesProductSchema,
  CreateCatalogProductBodySchema,
  StaffCapabilitySchema,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantRoute,
  archiveCatalogPresentationRoute,
  archiveCatalogProductRoute,
  archiveCatalogVariantRoute,
  createCatalogProductRoute,
  createOpenApiDocument,
  getCatalogProductRoute,
  listCatalogRoute,
  ListCatalogQuerySchema,
  openApiDocument,
  unarchiveCatalogPresentationRoute,
  unarchiveCatalogProductRoute,
  unarchiveCatalogVariantRoute,
  updateCatalogPresentationPricesRoute,
  updateCatalogPresentationRoute,
  updateCatalogProductRoute,
  updateCatalogVariantRoute,
} from "@mrconfetti-core/api";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const PRESENTATION = {
  id: "11111111-1111-4111-8111-111111111111",
  variantId: "22222222-2222-4222-8222-222222222222",
  packagingType: "closed_packaging",
  unitsPerPresentation: 100,
  soldOnlyComplete: false,
  sellingPriceCentavos: 500,
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
} as const;

describe("catalog presentation schemas", () => {
  it("keeps costs out of the sales projection and requires them in administration", () => {
    const sales = CatalogSalesPresentationSchema.parse(PRESENTATION);
    expect(sales).not.toHaveProperty("costCentavos");
    expect(CatalogSalesPresentationSchema.safeParse({ ...PRESENTATION, costCentavos: 300 }).success).toBe(
      false,
    );
    expect(CatalogAdministrationPresentationSchema.safeParse(PRESENTATION).success).toBe(false);
    expect(
      CatalogAdministrationPresentationSchema.parse({ ...PRESENTATION, costCentavos: 300 }),
    ).toMatchObject({ costCentavos: 300 });
  });

  it("selects the matching product projection", () => {
    const salesProduct = { id: PRESENTATION.id, name: "Globo", archivedAt: null, createdAt: 1000, updatedAt: 1000, variants: [{ id: PRESENTATION.variantId, productId: PRESENTATION.id, size: null, color: null, design: null, material: null, archivedAt: null, createdAt: 1000, updatedAt: 1000, presentations: [PRESENTATION] }] };
    const administrationProduct = { ...salesProduct, variants: [{ ...salesProduct.variants[0], presentations: [{ ...PRESENTATION, costCentavos: 300 }] }] };
    expect(CatalogSalesProductSchema.safeParse(administrationProduct).success).toBe(false);
    expect(CatalogAdministrationProductSchema.parse(administrationProduct)).toBeTruthy();
    expect(CatalogProductResponseSchema.parse(salesProduct)).toMatchObject({ name: "Globo" });
  });

  it("requires a nullable archivedAt timestamp on catalog responses", () => {
    expect(CatalogSalesPresentationSchema.safeParse(PRESENTATION).success).toBe(true);
    expect(CatalogSalesPresentationSchema.safeParse({ ...PRESENTATION, archivedAt: 1200 }).success).toBe(
      true,
    );
    expect(
      CatalogSalesPresentationSchema.safeParse({ ...PRESENTATION, archivedAt: undefined }).success,
    ).toBe(false);
    expect(CatalogSalesPresentationSchema.safeParse({ ...PRESENTATION, archivedAt: -1 }).success).toBe(
      false,
    );
    expect(
      CatalogSalesPresentationSchema.safeParse({ ...PRESENTATION, archivedAt: "1200" }).success,
    ).toBe(false);
    const salesProduct = { id: PRESENTATION.id, name: "Globo", archivedAt: 1300, createdAt: 1000, updatedAt: 1300, variants: [] };
    expect(CatalogProductResponseSchema.safeParse(salesProduct).success).toBe(true);
    expect(
      CatalogProductResponseSchema.safeParse({ ...salesProduct, archivedAt: undefined }).success,
    ).toBe(false);
    expect(CatalogAdministrationProductSchema.safeParse(salesProduct).success).toBe(true);
  });

  it("rejects centavo values above the safe integer bound", () => {
    expect(
      CatalogSalesPresentationSchema.safeParse({
        ...PRESENTATION,
        sellingPriceCentavos: MAX_SAFE_INTEGER,
      }).success,
    ).toBe(true);
    expect(
      CatalogSalesPresentationSchema.safeParse({
        ...PRESENTATION,
        sellingPriceCentavos: MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
    expect(
      CatalogAdministrationPresentationSchema.safeParse({
        ...PRESENTATION,
        costCentavos: MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
    expect(
      UpdateCatalogPresentationPricesBodySchema.safeParse({
        sellingPriceCentavos: MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
    expect(
      UpdateCatalogPresentationPricesBodySchema.safeParse({
        costCentavos: MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
  });
});

describe("catalog request schemas", () => {
  it("accepts optional variants on product creation with the variant body validation", () => {
    expect(CreateCatalogProductBodySchema.parse({ name: "  Globo  " })).toEqual({
      name: "Globo",
    });
    expect(CreateCatalogProductBodySchema.parse({ name: "Globo", variants: [] })).toEqual({
      name: "Globo",
      variants: [],
    });
    expect(
      CreateCatalogProductBodySchema.parse({
        name: "  Globo  ",
        variants: [{ size: " #5 ", color: "rojo" }, {}],
      }),
    ).toEqual({
      name: "Globo",
      variants: [{ size: "#5", color: "rojo" }, {}],
    });
    for (const variants of [[{ color: "" }], [{ color: "   " }], [{ size: 5 }], "rojo", [null]]) {
      expect(CreateCatalogProductBodySchema.safeParse({ name: "Globo", variants }).success).toBe(
        false,
      );
    }
  });

  it("rejects invalid product, presentation and price bodies", () => {
    expect(CreateCatalogProductBodySchema.safeParse({ name: "   " }).success).toBe(false);
    expect(
      AddCatalogPresentationBodySchema.safeParse({
        packagingType: "closed_packaging",
        unitsPerPresentation: 0,
        soldOnlyComplete: false,
      }).success,
    ).toBe(false);
    expect(UpdateCatalogPresentationPricesBodySchema.safeParse({}).success).toBe(false);
    expect(
      UpdateCatalogPresentationPricesBodySchema.safeParse({ sellingPriceCentavos: 500 }).success,
    ).toBe(true);
    expect(
      UpdateCatalogPresentationPricesBodySchema.safeParse({ costCentavos: -1 }).success,
    ).toBe(false);
  });

  it("validates catalog listing query parameters", () => {
    expect(ListCatalogQuerySchema.parse({})).toEqual({});
    expect(
      ListCatalogQuerySchema.parse({
        query: "  Globo  ",
        includeArchived: "true",
        limit: "25",
        after: "11111111-1111-4111-8111-111111111111",
      }),
    ).toEqual({
      query: "Globo",
      includeArchived: true,
      limit: 25,
      after: "11111111-1111-4111-8111-111111111111",
    });
    expect(ListCatalogQuerySchema.parse({ includeArchived: "false", limit: "100" })).toEqual({
      includeArchived: false,
      limit: 100,
    });
    for (const invalid of [
      { query: "q".repeat(101) },
      { limit: "0" },
      { limit: "101" },
      { limit: "1.5" },
      { limit: "abc" },
      { includeArchived: "maybe" },
      { after: "" },
    ]) {
      expect(ListCatalogQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("validates product, variant and presentation edit bodies", () => {
    expect(UpdateCatalogProductBodySchema.safeParse({ name: "   " }).success).toBe(false);
    expect(UpdateCatalogProductBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateCatalogProductBodySchema.parse({ name: "  Globo  " })).toEqual({
      name: "Globo",
    });
    expect(UpdateCatalogVariantBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateCatalogVariantBodySchema.safeParse({ color: "" }).success).toBe(false);
    expect(UpdateCatalogVariantBodySchema.safeParse({ size: "#5" }).success).toBe(true);
    expect(UpdateCatalogVariantBodySchema.safeParse({ color: null }).success).toBe(true);
    expect(UpdateCatalogPresentationBodySchema.safeParse({}).success).toBe(false);
    expect(
      UpdateCatalogPresentationBodySchema.safeParse({ unitsPerPresentation: 0 }).success,
    ).toBe(false);
    expect(
      UpdateCatalogPresentationBodySchema.safeParse({ packagingType: "open_box" }).success,
    ).toBe(false);
    expect(
      UpdateCatalogPresentationBodySchema.safeParse({ soldOnlyComplete: true }).success,
    ).toBe(true);
  });
});

describe("catalog route contracts", () => {
  const routes = [
    [listCatalogRoute, "get", "/api/catalog/products", 200],
    [createCatalogProductRoute, "post", "/api/catalog/products", 201],
    [getCatalogProductRoute, "get", "/api/catalog/products/{productId}", 200],
    [addCatalogVariantRoute, "post", "/api/catalog/products/{productId}/variants", 201],
    [addCatalogPresentationRoute, "post", "/api/catalog/variants/{variantId}/presentations", 201],
    [updateCatalogPresentationPricesRoute, "patch", "/api/catalog/presentations/{presentationId}/prices", 200],
    [updateCatalogProductRoute, "patch", "/api/catalog/products/{productId}", 200],
    [updateCatalogVariantRoute, "patch", "/api/catalog/variants/{variantId}", 200],
    [updateCatalogPresentationRoute, "patch", "/api/catalog/presentations/{presentationId}", 200],
    [archiveCatalogProductRoute, "post", "/api/catalog/products/{productId}/archive", 200],
    [unarchiveCatalogProductRoute, "post", "/api/catalog/products/{productId}/unarchive", 200],
    [archiveCatalogVariantRoute, "post", "/api/catalog/variants/{variantId}/archive", 200],
    [unarchiveCatalogVariantRoute, "post", "/api/catalog/variants/{variantId}/unarchive", 200],
    [archiveCatalogPresentationRoute, "post", "/api/catalog/presentations/{presentationId}/archive", 200],
    [unarchiveCatalogPresentationRoute, "post", "/api/catalog/presentations/{presentationId}/unarchive", 200],
  ] as const;

  it.each(routes)("defines a plain authenticated catalog route %s", (route, method, path, status) => {
    const contract = route as {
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
    expect(contract.responses[401]).toBeDefined();
    expect(contract.responses[403]).toBeDefined();
    expect("getRoutingPath" in route).toBe(false);
  });

  it("publishes catalog operations and capabilities in the shared OpenAPI document", () => {
    expect(listCatalogRoute.request.query).toBe(ListCatalogQuerySchema);
    const document = createOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, { tags: string[]; security: unknown; parameters?: unknown[] }>
    >;
    for (const [route, method, path] of routes) {
      const operation = paths[path]?.[method];
      expect(operation?.tags).toEqual(route.tags);
      expect(operation?.security).toEqual(route.security);
    }
    expect(document.components.schemas.CatalogProductResponse).toBeDefined();
    expect(document.components.schemas.CatalogVariantResponse).toBeDefined();
    expect(document.components.schemas.CatalogPresentationResponse).toBeDefined();
    expect(document.components.schemas.CatalogErrorResponse).toBeDefined();
    expect(paths["/api/catalog/products"]?.get?.parameters).toEqual([
      {
        name: "query",
        in: "query",
        required: false,
        schema: { type: "string", maxLength: 100 },
        description: "Case-insensitive match on the product name",
      },
      {
        name: "includeArchived",
        in: "query",
        required: false,
        schema: { type: "boolean" },
        description: "Include archived products, variants and presentations",
      },
      {
        name: "limit",
        in: "query",
        required: false,
        schema: { type: "integer", minimum: 1, maximum: 100 },
        description: "Maximum number of products to return",
      },
      {
        name: "after",
        in: "query",
        required: false,
        schema: { type: "string", minLength: 1 },
        description: "Return products after this product id in listing order",
      },
    ]);
    expect(document.components.schemas.StaffProfileResponse.properties.capabilities.items.enum).toEqual(
      expect.arrayContaining(["catalog:manage", "stock:manage"]),
    );
    expect(openApiDocument).toEqual(document);
  });

  it("accepts the new staff capabilities in the shared enum", () => {
    expect(StaffCapabilitySchema.parse("catalog:manage")).toBe("catalog:manage");
    expect(StaffCapabilitySchema.parse("stock:manage")).toBe("stock:manage");
  });

  it("publishes the catalog contract bounds in the shared OpenAPI document", () => {
    const document = createOpenApiDocument();
    const schemas = document.components.schemas as unknown as Record<
      string,
      {
        properties?: Record<string, Record<string, unknown>>;
        minProperties?: number;
      }
    >;
    expect(schemas.CatalogSalesPresentation?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      variantId: { type: "string", minLength: 1 },
      unitsPerPresentation: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      sellingPriceCentavos: { minimum: 0, maximum: MAX_SAFE_INTEGER },
      archivedAt: { type: ["integer", "null"], minimum: 0 },
      createdAt: { type: "integer", minimum: 0 },
      updatedAt: { type: "integer", minimum: 0 },
    });
    expect(schemas.CatalogAdministrationPresentation?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      variantId: { type: "string", minLength: 1 },
      unitsPerPresentation: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      sellingPriceCentavos: { minimum: 0, maximum: MAX_SAFE_INTEGER },
      costCentavos: { minimum: 0, maximum: MAX_SAFE_INTEGER },
      archivedAt: { type: ["integer", "null"], minimum: 0 },
      createdAt: { type: "integer", minimum: 0 },
      updatedAt: { type: "integer", minimum: 0 },
    });
    for (const name of ["CatalogSalesVariant", "CatalogAdministrationVariant"]) {
      expect(schemas[name]?.properties).toMatchObject({
        id: { type: "string", minLength: 1 },
        productId: { type: "string", minLength: 1 },
        archivedAt: { type: ["integer", "null"], minimum: 0 },
        createdAt: { type: "integer", minimum: 0 },
        updatedAt: { type: "integer", minimum: 0 },
      });
    }
    for (const name of ["CatalogSalesProduct", "CatalogAdministrationProduct"]) {
      expect(schemas[name]?.properties).toMatchObject({
        id: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
        archivedAt: { type: ["integer", "null"], minimum: 0 },
        createdAt: { type: "integer", minimum: 0 },
        updatedAt: { type: "integer", minimum: 0 },
      });
    }
    expect(schemas.AddCatalogPresentationRequest?.properties).toMatchObject({
      unitsPerPresentation: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
    });
    expect(schemas.UpdateCatalogPresentationPricesRequest).toMatchObject({
      minProperties: 1,
      properties: {
        sellingPriceCentavos: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
        costCentavos: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
      },
    });
    expect(schemas.UpdateCatalogProductRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
      },
    });
    expect(schemas.CreateCatalogProductRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
        variants: {
          type: "array",
          items: { $ref: "#/components/schemas/AddCatalogVariantRequest" },
        },
      },
    });
    expect(schemas.UpdateCatalogVariantRequest).toMatchObject({
      type: "object",
      minProperties: 1,
      properties: {
        size: { type: ["string", "null"], minLength: 1 },
        color: { type: ["string", "null"], minLength: 1 },
        design: { type: ["string", "null"], minLength: 1 },
        material: { type: ["string", "null"], minLength: 1 },
      },
    });
    expect(schemas.UpdateCatalogPresentationRequest).toEqual({
      type: "object",
      minProperties: 1,
      properties: {
        packagingType: { type: "string", enum: ["closed_packaging", "loose_units"] },
        unitsPerPresentation: {
          type: "integer",
          minimum: 1,
          maximum: MAX_SAFE_INTEGER,
        },
        soldOnlyComplete: { type: "boolean" },
      },
    });

    const paths = document.paths as unknown as Record<
      string,
      Record<
        string,
        {
          parameters?: Array<{ name: string; schema: Record<string, unknown> }>;
        }
      >
    >;
    const paramSchema = (path: string, method: string, name: string) =>
      paths[path]?.[method]?.parameters?.find((parameter) => parameter.name === name)?.schema;
    expect(paramSchema("/api/catalog/products/{productId}", "get", "productId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(paramSchema("/api/catalog/products/{productId}/variants", "post", "productId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(
      paramSchema("/api/catalog/variants/{variantId}/presentations", "post", "variantId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/catalog/presentations/{presentationId}/prices", "patch", "presentationId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/catalog/products/{productId}", "patch", "productId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/catalog/variants/{variantId}", "patch", "variantId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/catalog/presentations/{presentationId}", "patch", "presentationId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(paramSchema("/api/catalog/products/{productId}/archive", "post", "productId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(paramSchema("/api/catalog/products/{productId}/unarchive", "post", "productId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(paramSchema("/api/catalog/variants/{variantId}/archive", "post", "variantId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(paramSchema("/api/catalog/variants/{variantId}/unarchive", "post", "variantId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(
      paramSchema("/api/catalog/presentations/{presentationId}/archive", "post", "presentationId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/catalog/presentations/{presentationId}/unarchive", "post", "presentationId"),
    ).toEqual({ type: "string", minLength: 1 });
  });
});
