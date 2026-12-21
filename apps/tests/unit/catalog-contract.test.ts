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
  UpdateCatalogPresentationPricesBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantRoute,
  createCatalogProductRoute,
  createOpenApiDocument,
  getCatalogProductRoute,
  listCatalogRoute,
  openApiDocument,
  updateCatalogPresentationPricesRoute,
} from "@mrconfetti-core/api";

const PRESENTATION = {
  id: "11111111-1111-4111-8111-111111111111",
  variantId: "22222222-2222-4222-8222-222222222222",
  packagingType: "closed_packaging",
  unitsPerPresentation: 100,
  soldOnlyComplete: false,
  sellingPriceCentavos: 500,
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
    const salesProduct = { id: PRESENTATION.id, name: "Globo", createdAt: 1000, updatedAt: 1000, variants: [{ id: PRESENTATION.variantId, productId: PRESENTATION.id, size: null, color: null, design: null, material: null, createdAt: 1000, updatedAt: 1000, presentations: [PRESENTATION] }] };
    const administrationProduct = { ...salesProduct, variants: [{ ...salesProduct.variants[0], presentations: [{ ...PRESENTATION, costCentavos: 300 }] }] };
    expect(CatalogSalesProductSchema.safeParse(administrationProduct).success).toBe(false);
    expect(CatalogAdministrationProductSchema.parse(administrationProduct)).toBeTruthy();
    expect(CatalogProductResponseSchema.parse(salesProduct)).toMatchObject({ name: "Globo" });
  });
});

describe("catalog request schemas", () => {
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
});

describe("catalog route contracts", () => {
  const routes = [
    [listCatalogRoute, "get", "/api/catalog/products", 200],
    [createCatalogProductRoute, "post", "/api/catalog/products", 201],
    [getCatalogProductRoute, "get", "/api/catalog/products/{productId}", 200],
    [addCatalogVariantRoute, "post", "/api/catalog/products/{productId}/variants", 201],
    [addCatalogPresentationRoute, "post", "/api/catalog/variants/{variantId}/presentations", 201],
    [updateCatalogPresentationPricesRoute, "patch", "/api/catalog/presentations/{presentationId}/prices", 200],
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
    const document = createOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, { tags: string[]; security: unknown }>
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
    expect(document.components.schemas.StaffProfileResponse.properties.capabilities.items.enum).toEqual(
      expect.arrayContaining(["catalog:manage", "stock:manage"]),
    );
    expect(openApiDocument).toEqual(document);
  });

  it("accepts the new staff capabilities in the shared enum", () => {
    expect(StaffCapabilitySchema.parse("catalog:manage")).toBe("catalog:manage");
    expect(StaffCapabilitySchema.parse("stock:manage")).toBe("stock:manage");
  });
});
