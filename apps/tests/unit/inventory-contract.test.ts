import { describe, expect, it } from "vitest";

import {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementHistoryEntrySchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPackageOpeningResponseSchema,
  InventoryStockResponseSchema,
  ListInventoryMovementsQuerySchema,
  ListInventoryQuerySchema,
  OpenInventoryPackageBodySchema,
  RecordInventoryMovementBodySchema,
  createOpenApiDocument,
  getInventoryStockRoute,
  listInventoryMovementsRoute,
  listInventoryStockRoute,
  openApiDocument,
  openInventoryPackageRoute,
  recordInventoryMovementRoute,
} from "@mrconfetti-core/api";

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const PRESENTATION_ID = "33333333-3333-4333-8333-333333333333";
const MOVEMENT_ID = "44444444-4444-4444-8444-444444444444";

const STOCK = {
  presentationId: PRESENTATION_ID,
  onHand: 10,
  reserved: 4,
  available: 6,
  productId: PRODUCT_ID,
  productName: "Globo plateado",
  variantId: VARIANT_ID,
  variantAttributes: [
    { name: "Talla", value: "#5" },
    { name: "Color", value: "plateado" },
  ],
  packagingType: "closed_packaging",
  unitsPerPresentation: 100,
  soldOnlyComplete: false,
  archivedAt: null,
  variantArchivedAt: null,
  productArchivedAt: null,
};

const HISTORY_ENTRY = {
  id: MOVEMENT_ID,
  presentationId: PRESENTATION_ID,
  kind: "adjustment",
  direction: "decrease",
  quantity: 2,
  reason: "merma",
  openingId: null,
  createdAt: 3000,
};

const OPENING = {
  id: "55555555-5555-4555-8555-555555555555",
  sourcePresentationId: PRESENTATION_ID,
  targetPresentationId: "66666666-6666-4666-8666-666666666666",
  packagesOpened: 2,
  unitsAdded: 200,
  createdAt: 4000,
};

const MOVEMENT = {
  id: MOVEMENT_ID,
  presentationId: PRESENTATION_ID,
  kind: "reservation",
  direction: null,
  quantity: 4,
  reason: "pedido",
  actorId: "admin-1",
  createdAt: 2000,
};

describe("inventory stock schemas", () => {
  it("accepts stock rows with presentation metadata and never cost", () => {
    expect(InventoryStockResponseSchema.parse(STOCK)).toEqual(STOCK);
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, costCentavos: 300 }).success,
    ).toBe(false);
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, size: "#5" }).success,
    ).toBe(false);
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, variantAttributes: [{ name: "Color", value: "" }] })
        .success,
    ).toBe(false);
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, variantAttributes: [{ name: "Color" }] }).success,
    ).toBe(false);
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, variantAttributes: [{ name: "Color", value: "rojo", position: 0 }] })
        .success,
    ).toBe(false);
    expect(InventoryStockResponseSchema.safeParse({ ...STOCK, variantAttributes: [] }).success).toBe(
      true,
    );
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, available: -1 }).success,
    ).toBe(false);
    expect(InventoryStockResponseSchema.safeParse({ ...STOCK, onHand: 1.5 }).success).toBe(false);
    expect(InventoryStockResponseSchema.safeParse({ ...STOCK, presentationId: "" }).success).toBe(
      false,
    );
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, packagingType: "box" }).success,
    ).toBe(false);
    expect(InventoryStockResponseSchema.safeParse({ ...STOCK, productName: "" }).success).toBe(
      false,
    );
  });

  it("accepts history entries without staff, actor or idempotency fields", () => {
    expect(InventoryMovementHistoryEntrySchema.parse(HISTORY_ENTRY)).toEqual(HISTORY_ENTRY);
    expect(InventoryMovementHistoryEntrySchema.parse({ ...HISTORY_ENTRY, openingId: OPENING.id })).toEqual(
      { ...HISTORY_ENTRY, openingId: OPENING.id },
    );
    expect(
      InventoryMovementHistoryEntrySchema.safeParse({ ...HISTORY_ENTRY, actorId: "staff-1" })
        .success,
    ).toBe(false);
    expect(
      InventoryMovementHistoryEntrySchema.safeParse({ ...HISTORY_ENTRY, idempotencyKey: "key" })
        .success,
    ).toBe(false);
    expect(
      InventoryMovementHistoryEntrySchema.safeParse({ ...HISTORY_ENTRY, openingId: "" }).success,
    ).toBe(false);
    expect(
      InventoryMovementHistoryEntrySchema.safeParse({ ...HISTORY_ENTRY, kind: "sale" }).success,
    ).toBe(false);
  });

  it("validates listing query names and bounds", () => {
    expect(ListInventoryQuerySchema.parse({})).toEqual({});
    expect(
      ListInventoryQuerySchema.parse({
        query: "  globo  ",
        includeArchived: "true",
        limit: "25",
        after: PRESENTATION_ID,
      }),
    ).toEqual({
      query: "globo",
      includeArchived: true,
      limit: 25,
      after: PRESENTATION_ID,
    });
    expect(ListInventoryQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(ListInventoryQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(ListInventoryQuerySchema.safeParse({ includeArchived: "maybe" }).success).toBe(false);
    expect(ListInventoryQuerySchema.safeParse({ query: "q".repeat(101) }).success).toBe(false);
    expect(ListInventoryMovementsQuerySchema.parse({ limit: "25", after: MOVEMENT_ID })).toEqual({
      limit: 25,
      after: MOVEMENT_ID,
    });
    expect(ListInventoryMovementsQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
  });

  it("accepts stock movements with nullable direction, reason and actor", () => {
    expect(InventoryMovementResponseSchema.parse(MOVEMENT)).toEqual(MOVEMENT);
    expect(
      InventoryMovementResponseSchema.parse({
        ...MOVEMENT,
        kind: "adjustment",
        direction: "decrease",
        reason: "merma",
        actorId: null,
      }),
    ).toMatchObject({ kind: "adjustment", direction: "decrease", actorId: null });
    expect(InventoryMovementResponseSchema.safeParse({ ...MOVEMENT, kind: "sale" }).success).toBe(
      false,
    );
    expect(
      InventoryMovementResponseSchema.safeParse({ ...MOVEMENT, quantity: 0 }).success,
    ).toBe(false);
    expect(
      InventoryMovementResponseSchema.safeParse({ ...MOVEMENT, createdAt: -1 }).success,
    ).toBe(false);
    expect(
      InventoryMovementResponseSchema.safeParse({ ...MOVEMENT, direction: "sideways" }).success,
    ).toBe(false);
  });

  it("rejects integers above the safe integer bound", () => {
    expect(
      InventoryStockResponseSchema.safeParse({ ...STOCK, onHand: MAX_SAFE_INTEGER + 1 }).success,
    ).toBe(false);
    expect(
      InventoryMovementResponseSchema.safeParse({ ...MOVEMENT, quantity: MAX_SAFE_INTEGER + 1 })
        .success,
    ).toBe(false);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "receipt",
        quantity: MAX_SAFE_INTEGER + 1,
      }).success,
    ).toBe(false);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "receipt",
        quantity: MAX_SAFE_INTEGER,
      }).success,
    ).toBe(true);
  });

  it("validates movement kinds and adjustment directions", () => {
    expect(InventoryMovementKindSchema.options).toEqual([
      "receipt",
      "adjustment",
      "reservation",
      "reservation_release",
    ]);
    expect(InventoryAdjustmentDirectionSchema.options).toEqual(["increase", "decrease"]);
  });
});

describe("inventory movement request schema", () => {
  it("accepts receipt, reservation, release and adjustment with required reason", () => {
    expect(RecordInventoryMovementBodySchema.parse({ kind: "receipt", quantity: 10 })).toEqual({
      kind: "receipt",
      quantity: 10,
    });
    expect(
      RecordInventoryMovementBodySchema.parse({
        kind: "receipt",
        quantity: 10,
        reason: "  compra  ",
      }),
    ).toEqual({ kind: "receipt", quantity: 10, reason: "compra" });
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "reservation",
        quantity: 4,
        reason: "pedido",
      }).success,
    ).toBe(true);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "reservation_release",
        quantity: 2,
      }).success,
    ).toBe(true);
    expect(
      RecordInventoryMovementBodySchema.parse({
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "merma",
      }),
    ).toEqual({ kind: "adjustment", direction: "decrease", quantity: 1, reason: "merma" });
  });

  it("rejects adjustments without reason, reasonless blanks and invalid quantities", () => {
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
      }).success,
    ).toBe(false);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "   ",
      }).success,
    ).toBe(false);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "adjustment",
        quantity: 1,
        reason: "merma",
      }).success,
    ).toBe(false);
    expect(
      RecordInventoryMovementBodySchema.safeParse({
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "merma",
      }).success,
    ).toBe(true);
    expect(RecordInventoryMovementBodySchema.safeParse({ kind: "receipt", quantity: 0 }).success).toBe(
      false,
    );
    expect(RecordInventoryMovementBodySchema.safeParse({ kind: "receipt", quantity: -1 }).success).toBe(
      false,
    );
    expect(
      RecordInventoryMovementBodySchema.safeParse({ kind: "receipt", quantity: 1.5 }).success,
    ).toBe(false);
    expect(RecordInventoryMovementBodySchema.safeParse({ kind: "sale", quantity: 1 }).success).toBe(
      false,
    );
  });

  it("strips actor ids from request bodies so the session stays authoritative", () => {
    const parsed = RecordInventoryMovementBodySchema.parse({
      kind: "receipt",
      quantity: 3,
      actorId: "spoofed",
    });
    expect(parsed).toEqual({ kind: "receipt", quantity: 3 });
    expect(parsed).not.toHaveProperty("actorId");
  });

  it("accepts error messages", () => {
    expect(InventoryErrorResponseSchema.parse({ message: "Permission denied" })).toEqual({
      message: "Permission denied",
    });
    expect(InventoryErrorResponseSchema.safeParse({}).success).toBe(false);
  });

  it("validates package opening bodies and responses without cost", () => {
    expect(
      OpenInventoryPackageBodySchema.parse({
        targetPresentationId: OPENING.targetPresentationId,
        quantity: 2,
      }),
    ).toEqual({ targetPresentationId: OPENING.targetPresentationId, quantity: 2 });
    expect(
      OpenInventoryPackageBodySchema.safeParse({ targetPresentationId: "", quantity: 2 }).success,
    ).toBe(false);
    expect(
      OpenInventoryPackageBodySchema.safeParse({ targetPresentationId: OPENING.targetPresentationId, quantity: 0 })
        .success,
    ).toBe(false);
    expect(InventoryPackageOpeningResponseSchema.parse(OPENING)).toEqual(OPENING);
    expect(
      InventoryPackageOpeningResponseSchema.safeParse({ ...OPENING, costCentavos: 10 }).success,
    ).toBe(false);
    expect(
      InventoryPackageOpeningResponseSchema.safeParse({ ...OPENING, packagesOpened: 0 }).success,
    ).toBe(false);
  });
});

describe("inventory route contracts", () => {
  const routes = [
    [listInventoryStockRoute, "get", "/api/inventory/presentations", 200],
    [getInventoryStockRoute, "get", "/api/inventory/presentations/{presentationId}/stock", 200],
    [
      listInventoryMovementsRoute,
      "get",
      "/api/inventory/presentations/{presentationId}/movements",
      200,
    ],
    [
      recordInventoryMovementRoute,
      "post",
      "/api/inventory/presentations/{presentationId}/movements",
      201,
    ],
    [
      openInventoryPackageRoute,
      "post",
      "/api/inventory/presentations/{presentationId}/openings",
      201,
    ],
  ] as const;

  it.each(routes)(
    "defines a plain authenticated inventory route %s",
    (route, method, path, status) => {
      const contract = route as {
        method: string;
        path: string;
        tags: string[];
        security: unknown;
        responses: Record<number, { description: string }>;
      };
      expect(contract.method).toBe(method);
      expect(contract.path).toBe(path);
      expect(contract.tags).toEqual(["Inventory"]);
      expect(contract.security).toEqual([{ bearerAuth: [] }]);
      expect(contract.responses[status]?.description).toEqual(expect.any(String));
      expect(contract.responses[400]).toBeDefined();
      expect(contract.responses[401]).toBeDefined();
      expect(contract.responses[403]).toBeDefined();
      expect(contract.responses[404]).toBeDefined();
      expect(contract.responses[409]).toBeDefined();
      expect("getRoutingPath" in route).toBe(false);
    },
  );

  it("requires a UUID idempotency key header on movement recording and package opening", () => {
    const headersList = [
      recordInventoryMovementRoute.request.headers,
      openInventoryPackageRoute.request.headers,
    ];
    for (const value of headersList) {
      const headers = value as {
        safeParse(value: unknown): { success: boolean };
      };
      expect(headers).toBeDefined();
      expect(
        headers.safeParse({ "idempotency-key": "44444444-4444-4444-8444-444444444444" }).success,
      ).toBe(true);
      expect(headers.safeParse({}).success).toBe(false);
      expect(headers.safeParse({ "idempotency-key": "not-a-uuid" }).success).toBe(false);
      expect(
        headers.safeParse({ "Idempotency-Key": "44444444-4444-4444-8444-444444444444" }).success,
      ).toBe(false);
    }
  });

  it("publishes inventory operations and schemas in the shared OpenAPI document", () => {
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
    const components = document.components.schemas as unknown as Record<string, unknown>;
    expect(components.InventoryStockResponse).toBeDefined();
    expect(components.InventoryVariantAttribute).toBeDefined();
    expect(components.InventoryStockListResponse).toBeDefined();
    expect(components.InventoryMovementResponse).toBeDefined();
    expect(components.InventoryMovementHistoryEntry).toBeDefined();
    expect(components.InventoryMovementHistoryResponse).toBeDefined();
    expect(components.InventoryPackageOpeningResponse).toBeDefined();
    expect(components.InventoryOpenPackageRequest).toBeDefined();
    expect(components.InventoryRecordMovementRequest).toBeDefined();
    expect(components.InventoryErrorResponse).toBeDefined();
    expect(JSON.stringify(components.InventoryStockResponse)).not.toContain("cost");
    expect(JSON.stringify(components.InventoryStockListResponse)).not.toContain("cost");
    expect(JSON.stringify(components.InventoryMovementHistoryEntry)).not.toContain("actor");
    expect(JSON.stringify(components.InventoryMovementHistoryEntry)).not.toContain("cost");
    expect(JSON.stringify(components.InventoryPackageOpeningResponse)).not.toContain("cost");
    expect(JSON.stringify(components.InventoryMovementHistoryEntry)).not.toContain(
      "idempotency",
    );
    expect(openApiDocument).toEqual(document);
  });

  it("publishes inventory contract bounds in the shared OpenAPI document", () => {
    const document = createOpenApiDocument();
    const schemas = document.components.schemas as unknown as Record<
      string,
      {
        properties?: Record<string, Record<string, unknown>>;
        oneOf?: Array<{ properties?: Record<string, Record<string, unknown>> }>;
      }
    >;
    expect(schemas.InventoryStockResponse?.properties).toMatchObject({
      presentationId: { type: "string", minLength: 1 },
      onHand: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
      reserved: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
      available: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
      productId: { type: "string", minLength: 1 },
      productName: { type: "string", minLength: 1 },
      variantId: { type: "string", minLength: 1 },
      variantAttributes: {
        type: "array",
        items: { $ref: "#/components/schemas/InventoryVariantAttribute" },
      },
      packagingType: { type: "string", enum: ["closed_packaging", "loose_units"] },
      unitsPerPresentation: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      soldOnlyComplete: { type: "boolean" },
      archivedAt: { type: ["integer", "null"], minimum: 0 },
      variantArchivedAt: { type: ["integer", "null"], minimum: 0 },
      productArchivedAt: { type: ["integer", "null"], minimum: 0 },
    });
    expect(schemas.InventoryStockResponse?.properties).not.toHaveProperty("size");
    expect(schemas.InventoryStockResponse?.properties).not.toHaveProperty("color");
    expect(schemas.InventoryStockResponse?.properties).not.toHaveProperty("design");
    expect(schemas.InventoryStockResponse?.properties).not.toHaveProperty("material");
    expect(schemas.InventoryVariantAttribute?.properties).toEqual({
      name: { type: "string", minLength: 1 },
      value: { type: "string", minLength: 1 },
    });
    expect(schemas.InventoryMovementHistoryEntry?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      presentationId: { type: "string", minLength: 1 },
      direction: { type: ["string", "null"], enum: ["increase", "decrease", null] },
      quantity: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      reason: { type: ["string", "null"] },
      openingId: { type: ["string", "null"], minLength: 1 },
      createdAt: { type: "integer", minimum: 0 },
    });
    expect(schemas.InventoryPackageOpeningResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      sourcePresentationId: { type: "string", minLength: 1 },
      targetPresentationId: { type: "string", minLength: 1 },
      packagesOpened: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      unitsAdded: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      createdAt: { type: "integer", minimum: 0 },
    });
    expect(schemas.InventoryOpenPackageRequest?.properties).toMatchObject({
      targetPresentationId: { type: "string", minLength: 1 },
      quantity: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
    });
    expect(schemas.InventoryMovementResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      presentationId: { type: "string", minLength: 1 },
      direction: { type: ["string", "null"], enum: ["increase", "decrease", null] },
      quantity: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      createdAt: { type: "integer", minimum: 0 },
    });
    expect(schemas.InventoryRecordMovementRequest?.oneOf).toHaveLength(4);
    for (const variant of schemas.InventoryRecordMovementRequest?.oneOf ?? []) {
      expect(variant.properties?.quantity).toEqual({
        type: "integer",
        minimum: 1,
        maximum: MAX_SAFE_INTEGER,
      });
      expect(variant.properties?.reason).toEqual({ type: "string", minLength: 1 });
    }

    const paths = document.paths as unknown as Record<
      string,
      Record<
        string,
        {
          parameters?: Array<{
            name: string;
            in: string;
            required: boolean;
            schema: Record<string, unknown>;
          }>;
        }
      >
    >;
    const parameter = (path: string, method: string, name: string, location: string) =>
      paths[path]?.[method]?.parameters?.find(
        (candidate) => candidate.name === name && candidate.in === location,
      );
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/stock",
        "get",
        "presentationId",
        "path",
      )?.schema,
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/movements",
        "post",
        "presentationId",
        "path",
      )?.schema,
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/movements",
        "post",
        "Idempotency-Key",
        "header",
      ),
    ).toMatchObject({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", format: "uuid" },
    });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/openings",
        "post",
        "Idempotency-Key",
        "header",
      ),
    ).toMatchObject({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", format: "uuid" },
    });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/openings",
        "post",
        "presentationId",
        "path",
      )?.schema,
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/movements",
        "get",
        "presentationId",
        "path",
      )?.schema,
    ).toEqual({ type: "string", minLength: 1 });
    expect(parameter("/api/inventory/presentations", "get", "query", "query")).toMatchObject({
      required: false,
      schema: { type: "string", maxLength: 100 },
      description: "Case-insensitive match on the product name or attribute values of the same variant",
    });
    expect(
      parameter("/api/inventory/presentations", "get", "includeArchived", "query"),
    ).toMatchObject({ required: false, schema: { type: "boolean" } });
    expect(parameter("/api/inventory/presentations", "get", "limit", "query")).toMatchObject({
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 100 },
    });
    expect(parameter("/api/inventory/presentations", "get", "after", "query")).toMatchObject({
      required: false,
      schema: { type: "string", minLength: 1 },
    });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/movements",
        "get",
        "limit",
        "query",
      ),
    ).toMatchObject({
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 100 },
    });
    expect(
      parameter(
        "/api/inventory/presentations/{presentationId}/movements",
        "get",
        "after",
        "query",
      ),
    ).toMatchObject({ required: false, schema: { type: "string", minLength: 1 } });
  });
});
