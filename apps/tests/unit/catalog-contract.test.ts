import { describe, expect, it } from "vitest";

import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantAttributeBodySchema,
  AddCatalogVariantBodySchema,
  CatalogAdministrationPresentationSchema,
  CatalogAdministrationProductSchema,
  CatalogProductResponseSchema,
  CatalogSalesPresentationSchema,
  CatalogSalesProductSchema,
  CatalogVariantAttributeSchema,
  CatalogVariantAttributeValueSchema,
  CreateCatalogProductBodySchema,
  RenameCatalogVariantAttributeBodySchema,
  StaffCapabilitySchema,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantAttributeRoute,
  addCatalogVariantRoute,
  archiveCatalogPresentationRoute,
  archiveCatalogProductRoute,
  archiveCatalogVariantRoute,
  createCatalogProductRoute,
  createOpenApiDocument,
  deleteCatalogVariantAttributeRoute,
  getCatalogProductRoute,
  listCatalogRoute,
  ListCatalogQuerySchema,
  openApiDocument,
  renameCatalogVariantAttributeRoute,
  unarchiveCatalogPresentationRoute,
  unarchiveCatalogProductRoute,
  unarchiveCatalogVariantRoute,
  updateCatalogPresentationPricesRoute,
  updateCatalogPresentationRoute,
  updateCatalogProductRoute,
  updateCatalogVariantRoute,
} from "@mrconfetti-core/api";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const ATTRIBUTE_ID = "55555555-5555-4555-8555-555555555555";
const PRESENTATION = {
  id: "33333333-3333-4333-8333-333333333333",
  variantId: VARIANT_ID,
  packagingType: "closed_packaging",
  unitsPerPresentation: 100,
  soldOnlyComplete: false,
  sellingPriceCentavos: 500,
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
} as const;
const ATTRIBUTE = { id: ATTRIBUTE_ID, name: "Color" } as const;
const ATTRIBUTE_VALUE = {
  attributeId: ATTRIBUTE_ID,
  name: "Color",
  value: "plateado",
} as const;

describe("catalog variant attribute schemas", () => {
  it("accepts strict attribute definitions and variant attribute values", () => {
    expect(CatalogVariantAttributeSchema.parse(ATTRIBUTE)).toEqual(ATTRIBUTE);
    expect(CatalogVariantAttributeValueSchema.parse(ATTRIBUTE_VALUE)).toEqual(ATTRIBUTE_VALUE);
    expect(CatalogVariantAttributeSchema.safeParse({ ...ATTRIBUTE, position: 0 }).success).toBe(
      false,
    );
    expect(CatalogVariantAttributeSchema.safeParse({ ...ATTRIBUTE, name: "" }).success).toBe(false);
    expect(
      CatalogVariantAttributeValueSchema.safeParse({ ...ATTRIBUTE_VALUE, value: "" }).success,
    ).toBe(false);
    expect(
      CatalogVariantAttributeValueSchema.safeParse({
        ...ATTRIBUTE_VALUE,
        size: "#5",
      }).success,
    ).toBe(false);
  });
});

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

  it("selects the matching product projection with flexible variant attributes", () => {
    const salesProduct = {
      id: PRODUCT_ID,
      name: "Globo",
      variantAttributes: [ATTRIBUTE],
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
      variants: [
        {
          id: VARIANT_ID,
          productId: PRODUCT_ID,
          attributes: [ATTRIBUTE_VALUE],
          archivedAt: null,
          createdAt: 1000,
          updatedAt: 1000,
          presentations: [PRESENTATION],
        },
      ],
    };
    const administrationProduct = {
      ...salesProduct,
      variants: [
        {
          ...salesProduct.variants[0],
          presentations: [{ ...PRESENTATION, costCentavos: 300 }],
        },
      ],
    };
    expect(CatalogSalesProductSchema.safeParse(administrationProduct).success).toBe(false);
    expect(CatalogAdministrationProductSchema.parse(administrationProduct)).toBeTruthy();
    expect(CatalogProductResponseSchema.parse(salesProduct)).toMatchObject({ name: "Globo" });
    expect(
      CatalogSalesProductSchema.safeParse({
        ...salesProduct,
        variants: [{ ...salesProduct.variants[0], size: null }],
      }).success,
    ).toBe(false);
    expect(
      CatalogSalesProductSchema.safeParse({
        ...salesProduct,
        variants: [{ ...salesProduct.variants[0], attributes: [{ ...ATTRIBUTE_VALUE, color: null }] }],
      }).success,
    ).toBe(false);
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
    const salesProduct = {
      id: PRODUCT_ID,
      name: "Globo",
      variantAttributes: [],
      archivedAt: 1300,
      createdAt: 1000,
      updatedAt: 1300,
      variants: [],
    };
    expect(CatalogProductResponseSchema.safeParse(salesProduct).success).toBe(true);
    expect(
      CatalogProductResponseSchema.safeParse({ ...salesProduct, archivedAt: undefined }).success,
    ).toBe(false);
    expect(
      CatalogProductResponseSchema.safeParse({ ...salesProduct, variantAttributes: undefined })
        .success,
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
  it("accepts optional attribute definitions and variants on product creation", () => {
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
        variantAttributes: [{ name: "  Color  " }, { name: "Diseño" }],
        variants: [
          {
            attributes: [
              { attributeName: " Color ", value: " rojo " },
              { attributeName: "Diseño", value: " liso " },
            ],
          },
          { attributes: [] },
          {},
        ],
      }),
    ).toEqual({
      name: "Globo",
      variantAttributes: [{ name: "Color" }, { name: "Diseño" }],
      variants: [
        {
          attributes: [
            { attributeName: "Color", value: "rojo" },
            { attributeName: "Diseño", value: "liso" },
          ],
        },
        { attributes: [] },
        {},
      ],
    });
    for (const body of [
      { name: "Globo", variantAttributes: [{ name: "   " }] },
      { name: "Globo", variantAttributes: [{ name: 5 }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: "" }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: "   " }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "", value: "rojo" }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: 5 }] }] },
      { name: "Globo", variants: "rojo" },
      { name: "Globo", variants: [null] },
      { name: "Globo", variants: [{ attributes: "rojo" }] },
    ]) {
      expect(CreateCatalogProductBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("validates optional variant attribute lists on variant creation", () => {
    expect(AddCatalogVariantBodySchema.parse({})).toEqual({});
    expect(AddCatalogVariantBodySchema.parse({ attributes: [] })).toEqual({ attributes: [] });
    expect(
      AddCatalogVariantBodySchema.parse({
        attributes: [{ attributeId: ATTRIBUTE_ID, value: "  rojo  " }],
      }),
    ).toEqual({
      attributes: [{ attributeId: ATTRIBUTE_ID, value: "rojo" }],
    });
    for (const body of [
      { attributes: [{ attributeId: ATTRIBUTE_ID, value: "" }] },
      { attributes: [{ attributeId: "", value: "rojo" }] },
      { attributes: [{ attributeId: ATTRIBUTE_ID, value: "rojo" }, { attributeId: ATTRIBUTE_ID, value: "azul" }] },
      { attributes: "rojo" },
    ]) {
      expect(AddCatalogVariantBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it("validates product attribute add and rename bodies", () => {
    for (const schema of [
      AddCatalogVariantAttributeBodySchema,
      RenameCatalogVariantAttributeBodySchema,
    ]) {
      expect(schema.parse({ name: "  Talla  " })).toEqual({ name: "Talla" });
      expect(schema.safeParse({ name: "   " }).success).toBe(false);
      expect(schema.safeParse({ name: 5 }).success).toBe(false);
      expect(schema.safeParse({}).success).toBe(false);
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
        after: PRODUCT_ID,
      }),
    ).toEqual({
      query: "Globo",
      includeArchived: true,
      limit: 25,
      after: PRODUCT_ID,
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
    expect(UpdateCatalogVariantBodySchema.safeParse({ attributes: [] }).success).toBe(false);
    expect(
      UpdateCatalogVariantBodySchema.safeParse({
        attributes: [{ attributeId: ATTRIBUTE_ID, value: "" }],
      }).success,
    ).toBe(false);
    expect(
      UpdateCatalogVariantBodySchema.safeParse({
        attributes: [{ attributeId: ATTRIBUTE_ID, value: "   " }],
      }).success,
    ).toBe(false);
    expect(
      UpdateCatalogVariantBodySchema.safeParse({
        attributes: [
          { attributeId: ATTRIBUTE_ID, value: "rojo" },
          { attributeId: ATTRIBUTE_ID, value: null },
        ],
      }).success,
    ).toBe(false);
    expect(
      UpdateCatalogVariantBodySchema.parse({
        attributes: [{ attributeId: ATTRIBUTE_ID, value: " #5 " }],
      }),
    ).toEqual({
      attributes: [{ attributeId: ATTRIBUTE_ID, value: "#5" }],
    });
    expect(
      UpdateCatalogVariantBodySchema.parse({
        attributes: [
          { attributeId: ATTRIBUTE_ID, value: null },
          { attributeId: "66666666-6666-4666-8666-666666666666", value: "rojo" },
        ],
      }),
    ).toEqual({
      attributes: [
        { attributeId: ATTRIBUTE_ID, value: null },
        { attributeId: "66666666-6666-4666-8666-666666666666", value: "rojo" },
      ],
    });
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
    [
      addCatalogVariantAttributeRoute,
      "post",
      "/api/catalog/products/{productId}/variant-attributes",
      201,
    ],
    [
      renameCatalogVariantAttributeRoute,
      "patch",
      "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
      200,
    ],
    [
      deleteCatalogVariantAttributeRoute,
      "delete",
      "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
      200,
    ],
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
    expect(document.components.schemas.CatalogVariantAttribute).toBeDefined();
    expect(document.components.schemas.CatalogVariantAttributeValue).toBeDefined();
    expect(document.components.schemas.CatalogErrorResponse).toBeDefined();
    expect(paths["/api/catalog/products"]?.get?.parameters).toEqual([
      {
        name: "query",
        in: "query",
        required: false,
        schema: { type: "string", maxLength: 100 },
        description: "Case-insensitive match on the product name or attribute values of the same variant",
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
      {
        name: "categoryId",
        in: "query",
        required: false,
        schema: { type: "string", minLength: 1 },
        description: "Filter products by category, including descendant categories",
      },
      {
        name: "tagId",
        in: "query",
        required: false,
        schema: { type: "string", minLength: 1 },
        description: "Filter products by tag",
      },
      {
        name: "uncategorized",
        in: "query",
        required: false,
        schema: { type: "boolean" },
        description: "Filter products without a category",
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
        required?: string[];
        items?: unknown;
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
    expect(schemas.CatalogVariantAttribute).toEqual({
      type: "object",
      required: ["id", "name"],
      properties: {
        id: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
      },
    });
    expect(schemas.CatalogVariantAttributeValue).toEqual({
      type: "object",
      required: ["attributeId", "name", "value"],
      properties: {
        attributeId: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
        value: { type: "string", minLength: 1 },
      },
    });
    for (const name of ["CatalogSalesVariant", "CatalogAdministrationVariant"]) {
      expect(schemas[name]?.properties).toMatchObject({
        id: { type: "string", minLength: 1 },
        productId: { type: "string", minLength: 1 },
        attributes: {
          type: "array",
          items: { $ref: "#/components/schemas/CatalogVariantAttributeValue" },
        },
        archivedAt: { type: ["integer", "null"], minimum: 0 },
        createdAt: { type: "integer", minimum: 0 },
        updatedAt: { type: "integer", minimum: 0 },
      });
      expect(schemas[name]?.properties).not.toHaveProperty("size");
      expect(schemas[name]?.properties).not.toHaveProperty("color");
      expect(schemas[name]?.properties).not.toHaveProperty("design");
      expect(schemas[name]?.properties).not.toHaveProperty("material");
    }
    for (const name of ["CatalogSalesProduct", "CatalogAdministrationProduct"]) {
      expect(schemas[name]?.properties).toMatchObject({
        id: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
        variantAttributes: {
          type: "array",
          items: { $ref: "#/components/schemas/CatalogVariantAttribute" },
        },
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
      minProperties: 1,
      properties: {
        name: { type: "string", minLength: 1 },
        categoryId: { type: ["string", "null"], minLength: 1 },
        tagIds: {
          type: "array",
          items: { type: "string", minLength: 1 },
        },
      },
    });
    expect(schemas.CreateCatalogProductRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
        variantAttributes: {
          type: "array",
          items: {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string", minLength: 1 },
            },
          },
        },
        variants: {
          type: "array",
          items: { $ref: "#/components/schemas/CreateCatalogProductVariantRequest" },
        },
        categoryId: { type: ["string", "null"], minLength: 1 },
        tagIds: {
          type: "array",
          items: { type: "string", minLength: 1 },
        },
      },
    });
    expect(schemas.CreateCatalogProductVariantRequest).toEqual({
      type: "object",
      properties: {
        attributes: {
          type: "array",
          items: {
            type: "object",
            required: ["attributeName", "value"],
            properties: {
              attributeName: { type: "string", minLength: 1 },
              value: { type: "string", minLength: 1 },
            },
          },
        },
      },
    });
    expect(schemas.AddCatalogVariantRequest).toEqual({
      type: "object",
      properties: {
        attributes: {
          type: "array",
          items: {
            type: "object",
            required: ["attributeId", "value"],
            properties: {
              attributeId: { type: "string", minLength: 1 },
              value: { type: "string", minLength: 1 },
            },
          },
        },
      },
    });
    expect(schemas.AddCatalogVariantAttributeRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
      },
    });
    expect(schemas.RenameCatalogVariantAttributeRequest).toEqual({
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1 },
      },
    });
    expect(schemas.UpdateCatalogVariantRequest).toEqual({
      type: "object",
      required: ["attributes"],
      properties: {
        attributes: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["attributeId", "value"],
            properties: {
              attributeId: { type: "string", minLength: 1 },
              value: { type: ["string", "null"], minLength: 1 },
            },
          },
        },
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
      paramSchema(
        "/api/catalog/products/{productId}/variant-attributes",
        "post",
        "productId",
      ),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema(
        "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
        "patch",
        "productId",
      ),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema(
        "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
        "patch",
        "attributeId",
      ),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema(
        "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
        "delete",
        "attributeId",
      ),
    ).toEqual({ type: "string", minLength: 1 });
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
