import { describe, expect, it } from "vitest";

import {
  CancelOrderBodySchema,
  CreateOrderBodySchema,
  ListOrdersQuerySchema,
  OrderCustomerResponseSchema,
  OrderErrorResponseSchema,
  OrderEventResponseSchema,
  OrderIdempotencyHeadersSchema,
  OrderLineResponseSchema,
  OrderListResponseSchema,
  OrderParamsSchema,
  OrderResponseSchema,
  OrderSettingsResponseSchema,
  OrderStatusSchema,
  OrderTaxIdTypeSchema,
  RejectOrderPaymentBodySchema,
  StaffCapabilitySchema,
  UpdateOrderSettingsBodySchema,
  approveOrderPaymentRoute,
  cancelOrderRoute,
  createOpenApiDocument,
  createOrderRoute,
  getOrderRoute,
  getOrderSettingsRoute,
  listOrdersRoute,
  openApiDocument,
  rejectOrderPaymentRoute,
  submitOrderPaymentReviewRoute,
  updateOrderSettingsRoute,
} from "@mrconfetti-core/api";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const LINE_ID = "22222222-2222-4222-8222-222222222222";
const EVENT_ID = "33333333-3333-4333-8333-333333333333";
const PRESENTATION_ID = "44444444-4444-4444-8444-444444444444";
const CUSTOMER_ID = "55555555-5555-4555-8555-555555555555";
const ADDRESS_ID = "66666666-6666-4666-8666-666666666666";
const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const MAX_EPOCH_MS = 8_640_000_000_000_000;

const ORDER = {
  id: ORDER_ID,
  status: "awaiting_payment",
  customer: {
    kind: "guest",
    customerId: null,
    addressId: null,
    name: "Carlos Ruiz",
    phone: "3333-4444",
    taxIdType: "consumidor_final",
    taxId: null,
    addressLine: "Zona 1",
    municipio: null,
    departamento: null,
    reference: null,
  },
  lines: [
    {
      id: LINE_ID,
      presentationId: PRESENTATION_ID,
      quantity: 2,
      unitPriceCentavos: 1_234,
      lineTotalCentavos: 2_468,
    },
  ],
  totalCentavos: 2_468,
  expiresAt: 10_000,
  remainingMs: null,
  createdAt: 1_000,
  updatedAt: 1_000,
  events: [
    {
      id: EVENT_ID,
      fromStatus: null,
      toStatus: "awaiting_payment",
      reason: null,
      createdAt: 1_000,
    },
  ],
};

describe("order response schemas", () => {
  it("accepts an order with customer snapshot, lines, totals and actorless events", () => {
    expect(OrderResponseSchema.parse(ORDER)).toEqual(ORDER);
    expect(OrderListResponseSchema.parse([ORDER])).toEqual([ORDER]);
    expect(
      OrderCustomerResponseSchema.parse({
        ...ORDER.customer,
        kind: "registered",
        customerId: CUSTOMER_ID,
        addressId: ADDRESS_ID,
        taxIdType: "nit",
        taxId: "12345678-9",
      }),
    ).toMatchObject({ kind: "registered", customerId: CUSTOMER_ID, addressId: ADDRESS_ID });
    expect(OrderTaxIdTypeSchema.options).toEqual(["nit", "consumidor_final"]);
    expect(OrderStatusSchema.options).toEqual([
      "awaiting_payment",
      "payment_review",
      "confirmed",
      "cancelled",
      "expired",
    ]);
  });

  it("rejects actor identity, cost, unknown fields and out of range values", () => {
    expect(
      OrderEventResponseSchema.safeParse({ ...ORDER.events[0], actorId: "staff-1" }).success,
    ).toBe(false);
    expect(OrderResponseSchema.safeParse({ ...ORDER, costCentavos: 10 }).success).toBe(false);
    expect(
      OrderResponseSchema.safeParse({
        ...ORDER,
        lines: [{ ...ORDER.lines[0], costCentavos: 10 }],
      }).success,
    ).toBe(false);
    expect(OrderResponseSchema.safeParse({ ...ORDER, status: "paid" }).success).toBe(false);
    expect(OrderResponseSchema.safeParse({ ...ORDER, totalCentavos: -1 }).success).toBe(false);
    expect(
      OrderResponseSchema.safeParse({ ...ORDER, totalCentavos: MAX_SAFE_INTEGER + 1 }).success,
    ).toBe(false);
    expect(
      OrderResponseSchema.safeParse({
        ...ORDER,
        lines: [{ ...ORDER.lines[0], quantity: 0 }],
      }).success,
    ).toBe(false);
    expect(
      OrderResponseSchema.safeParse({
        ...ORDER,
        lines: [{ ...ORDER.lines[0], quantity: MAX_SAFE_INTEGER + 1 }],
      }).success,
    ).toBe(false);
    expect(OrderResponseSchema.safeParse({ ...ORDER, createdAt: -1 }).success).toBe(false);
    expect(OrderResponseSchema.safeParse({ ...ORDER, expiresAt: MAX_EPOCH_MS + 1 }).success).toBe(
      false,
    );
    expect(OrderResponseSchema.safeParse({ ...ORDER, customer: { ...ORDER.customer, name: "" } }).success).toBe(
      false,
    );
    expect(
      OrderEventResponseSchema.safeParse({ ...ORDER.events[0], reason: "r".repeat(501) }).success,
    ).toBe(false);
    expect(OrderLineResponseSchema.safeParse(ORDER.lines[0]).success).toBe(true);
    expect(OrderErrorResponseSchema.parse({ message: "Order not found" })).toEqual({
      message: "Order not found",
    });
    expect(OrderErrorResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe("order request schemas", () => {
  it("accepts guest and registered orders and trims customer fields", () => {
    expect(
      CreateOrderBodySchema.parse({
        customer: {
          kind: "guest",
          name: "  Carlos Ruiz  ",
          phone: " 4444-5555 ",
          addressLine: " Zona 1 ",
          municipio: " Guatemala ",
          taxId: " 12345678-9 ",
        },
        lines: [{ presentationId: PRESENTATION_ID, quantity: 2 }],
      }),
    ).toEqual({
      customer: {
        kind: "guest",
        name: "Carlos Ruiz",
        phone: "4444-5555",
        addressLine: "Zona 1",
        municipio: "Guatemala",
        taxId: "12345678-9",
      },
      lines: [{ presentationId: PRESENTATION_ID, quantity: 2 }],
    });
    expect(
      CreateOrderBodySchema.parse({
        customer: {
          kind: "registered",
          customerId: CUSTOMER_ID,
          addressId: ADDRESS_ID,
        },
        lines: [{ presentationId: PRESENTATION_ID, quantity: 1 }],
      }),
    ).toEqual({
      customer: {
        kind: "registered",
        customerId: CUSTOMER_ID,
        addressId: ADDRESS_ID,
      },
      lines: [{ presentationId: PRESENTATION_ID, quantity: 1 }],
    });
  });

  it("rejects prices, actor, status and unknown fields in order bodies", () => {
    const valid = {
      customer: {
        kind: "guest",
        name: "Carlos",
        phone: "3333-4444",
        addressLine: "Zona 1",
      },
      lines: [{ presentationId: PRESENTATION_ID, quantity: 1 }],
    };
    expect(CreateOrderBodySchema.safeParse({ ...valid, actorId: "spoofed" }).success).toBe(false);
    expect(CreateOrderBodySchema.safeParse({ ...valid, status: "confirmed" }).success).toBe(false);
    expect(CreateOrderBodySchema.safeParse({ ...valid, totalCentavos: 1 }).success).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        lines: [{ presentationId: PRESENTATION_ID, quantity: 1, unitPriceCentavos: 1 }],
      }).success,
    ).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        customer: { ...valid.customer, extra: true },
      }).success,
    ).toBe(false);
    expect(CreateOrderBodySchema.safeParse({ ...valid, lines: [] }).success).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        lines: Array.from({ length: 101 }, (_, index) => ({
          presentationId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
          quantity: 1,
        })),
      }).success,
    ).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        lines: [
          { presentationId: PRESENTATION_ID, quantity: 1 },
          { presentationId: PRESENTATION_ID, quantity: 2 },
        ],
      }).success,
    ).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        lines: [{ presentationId: PRESENTATION_ID, quantity: 0 }],
      }).success,
    ).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        customer: { ...valid.customer, name: "n".repeat(201) },
      }).success,
    ).toBe(false);
    expect(
      CreateOrderBodySchema.safeParse({
        ...valid,
        customer: { ...valid.customer, taxId: "1".repeat(31) },
      }).success,
    ).toBe(false);
  });

  it("validates trimmed reasons from 1 to 500 characters and rejects extra fields", () => {
    for (const schema of [RejectOrderPaymentBodySchema, CancelOrderBodySchema]) {
      expect(schema.parse({ reason: "  Comprobante ilegible  " })).toEqual({
        reason: "Comprobante ilegible",
      });
      expect(schema.parse({ reason: "r".repeat(500) })).toEqual({ reason: "r".repeat(500) });
      expect(schema.safeParse({ reason: "   " }).success).toBe(false);
      expect(schema.safeParse({ reason: "" }).success).toBe(false);
      expect(schema.safeParse({ reason: "r".repeat(501) }).success).toBe(false);
      expect(schema.safeParse({}).success).toBe(false);
      expect(schema.safeParse({ reason: "ok", actorId: "spoofed" }).success).toBe(false);
      expect(schema.safeParse({ reason: "ok", status: "cancelled" }).success).toBe(false);
    }
  });

  it("validates settings, listing queries and the idempotency header", () => {
    expect(OrderSettingsResponseSchema.parse({ expiryHours: 24 })).toEqual({ expiryHours: 24 });
    expect(UpdateOrderSettingsBodySchema.parse({ expiryHours: 1 })).toEqual({ expiryHours: 1 });
    expect(UpdateOrderSettingsBodySchema.parse({ expiryHours: 720 })).toEqual({ expiryHours: 720 });
    expect(UpdateOrderSettingsBodySchema.safeParse({ expiryHours: 0 }).success).toBe(false);
    expect(UpdateOrderSettingsBodySchema.safeParse({ expiryHours: 721 }).success).toBe(false);
    expect(UpdateOrderSettingsBodySchema.safeParse({ expiryHours: 1.5 }).success).toBe(false);
    expect(
      UpdateOrderSettingsBodySchema.safeParse({ expiryHours: 24, actorId: "spoofed" }).success,
    ).toBe(false);
    expect(OrderSettingsResponseSchema.safeParse({ expiryHours: 721 }).success).toBe(false);
    expect(
      ListOrdersQuerySchema.parse({ status: "confirmed", limit: "100", after: ORDER_ID }),
    ).toEqual({ status: "confirmed", limit: 100, after: ORDER_ID });
    expect(ListOrdersQuerySchema.parse({})).toEqual({});
    expect(ListOrdersQuerySchema.safeParse({ status: "paid" }).success).toBe(false);
    expect(ListOrdersQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(ListOrdersQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(OrderParamsSchema.safeParse({ orderId: "" }).success).toBe(false);
    expect(
      OrderIdempotencyHeadersSchema.safeParse({ "idempotency-key": ORDER_ID }).success,
    ).toBe(true);
    expect(OrderIdempotencyHeadersSchema.safeParse({}).success).toBe(false);
    expect(
      OrderIdempotencyHeadersSchema.safeParse({ "idempotency-key": "not-a-uuid" }).success,
    ).toBe(false);
    expect(
      OrderIdempotencyHeadersSchema.safeParse({ "Idempotency-Key": ORDER_ID }).success,
    ).toBe(false);
  });

  it("accepts the additive orders capabilities in the shared enum", () => {
    expect(StaffCapabilitySchema.parse("orders:manage")).toBe("orders:manage");
    expect(StaffCapabilitySchema.parse("orders:administer")).toBe("orders:administer");
  });
});

describe("order route contracts", () => {
  const routes = [
    [listOrdersRoute, "get", "/api/orders", 200],
    [createOrderRoute, "post", "/api/orders", 201],
    [getOrderSettingsRoute, "get", "/api/orders/settings", 200],
    [updateOrderSettingsRoute, "put", "/api/orders/settings", 200],
    [getOrderRoute, "get", "/api/orders/{orderId}", 200],
    [submitOrderPaymentReviewRoute, "post", "/api/orders/{orderId}/payment-review", 200],
    [approveOrderPaymentRoute, "post", "/api/orders/{orderId}/payment-approval", 200],
    [rejectOrderPaymentRoute, "post", "/api/orders/{orderId}/payment-rejection", 200],
    [cancelOrderRoute, "post", "/api/orders/{orderId}/cancellation", 200],
  ] as const;

  it.each(routes)(
    "defines a plain authenticated order route %s",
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
      expect(contract.tags).toEqual(["Orders"]);
      expect(contract.security).toEqual([{ bearerAuth: [] }]);
      expect(contract.responses[status]?.description).toEqual(expect.any(String));
      expect(contract.responses[400]).toBeDefined();
      expect(contract.responses[401]).toBeDefined();
      expect(contract.responses[403]).toBeDefined();
      expect(contract.responses[404]).toBeDefined();
      expect(contract.responses[409]).toBeDefined();
      expect(contract.responses[500]).toBeDefined();
      expect("getRoutingPath" in route).toBe(false);
    },
  );

  it("requires a UUID idempotency key header on order creation", () => {
    const headers = createOrderRoute.request.headers as {
      safeParse(value: unknown): { success: boolean };
    };
    expect(
      headers.safeParse({ "idempotency-key": "44444444-4444-4444-8444-444444444444" }).success,
    ).toBe(true);
    expect(headers.safeParse({}).success).toBe(false);
    expect(headers.safeParse({ "idempotency-key": "not-a-uuid" }).success).toBe(false);
  });

  it("publishes order operations, schemas, bounds and capabilities in the shared OpenAPI document", () => {
    const document = createOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<
        string,
        {
          tags: string[];
          security: unknown;
          parameters?: Array<{
            name: string;
            in: string;
            required: boolean;
            schema: Record<string, unknown>;
          }>;
        }
      >
    >;
    for (const [route, method, path] of routes) {
      const operation = paths[path]?.[method];
      expect(operation?.tags).toEqual(route.tags);
      expect(operation?.security).toEqual(route.security);
    }
    const pathNames = Object.keys(paths);
    expect(pathNames.indexOf("/api/orders/settings")).toBeLessThan(
      pathNames.indexOf("/api/orders/{orderId}"),
    );
    const components = document.components.schemas as unknown as Record<
      string,
      {
        required?: string[];
        properties?: Record<string, Record<string, unknown>>;
      }
    >;
    expect(components.OrderResponse).toBeDefined();
    expect(components.OrderListResponse).toBeDefined();
    expect(components.OrderCustomerResponse).toBeDefined();
    expect(components.OrderLineResponse).toBeDefined();
    expect(components.OrderEventResponse).toBeDefined();
    expect(components.OrderSettingsResponse).toBeDefined();
    expect(components.OrderErrorResponse).toBeDefined();
    expect(components.CreateOrderRequest).toBeDefined();
    expect(components.RejectOrderPaymentRequest).toBeDefined();
    expect(components.CancelOrderRequest).toBeDefined();
    expect(components.UpdateOrderSettingsRequest).toBeDefined();
    expect(components.OrderResponse?.required).toEqual([
      "id",
      "status",
      "customer",
      "lines",
      "totalCentavos",
      "expiresAt",
      "remainingMs",
      "createdAt",
      "updatedAt",
      "events",
    ]);
    expect(components.OrderEventResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      fromStatus: {
        type: ["string", "null"],
        enum: [
          "awaiting_payment",
          "payment_review",
          "confirmed",
          "cancelled",
          "expired",
          null,
        ],
      },
      toStatus: {
        type: "string",
        enum: ["awaiting_payment", "payment_review", "confirmed", "cancelled", "expired"],
      },
      reason: { type: ["string", "null"], maxLength: 500 },
      createdAt: { type: "integer", minimum: 0, maximum: MAX_EPOCH_MS },
    });
    expect(components.OrderSettingsResponse?.properties).toMatchObject({
      expiryHours: { type: "integer", minimum: 1, maximum: 720 },
    });
    expect(components.OrderLineResponse?.properties).toMatchObject({
      quantity: { type: "integer", minimum: 1, maximum: MAX_SAFE_INTEGER },
      unitPriceCentavos: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
      lineTotalCentavos: { type: "integer", minimum: 0, maximum: MAX_SAFE_INTEGER },
    });
    expect(JSON.stringify(components.OrderEventResponse)).not.toContain("actor");
    expect(JSON.stringify(components.OrderResponse)).not.toContain("cost");
    expect(JSON.stringify(components.OrderListResponse)).not.toContain("cost");
    expect(
      document.components.schemas.StaffProfileResponse.properties.capabilities.items.enum,
    ).toEqual(expect.arrayContaining(["orders:manage", "orders:administer"]));
    const parameter = (
      path: string,
      method: string,
      name: string,
      location: string,
    ) =>
      paths[path]?.[method]?.parameters?.find(
        (candidate) => candidate.name === name && candidate.in === location,
      );
    expect(parameter("/api/orders", "post", "Idempotency-Key", "header")).toMatchObject({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", format: "uuid" },
    });
    expect(parameter("/api/orders", "get", "status", "query")).toMatchObject({
      required: false,
      schema: {
        type: "string",
        enum: ["awaiting_payment", "payment_review", "confirmed", "cancelled", "expired"],
      },
    });
    expect(parameter("/api/orders", "get", "limit", "query")).toMatchObject({
      required: false,
      schema: { type: "integer", minimum: 1, maximum: 100 },
    });
    expect(parameter("/api/orders", "get", "after", "query")).toMatchObject({
      required: false,
      schema: { type: "string", minLength: 1 },
    });
    expect(parameter("/api/orders/{orderId}", "get", "orderId", "path")?.schema).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(parameter("/api/orders/settings", "put", "orderId", "path")).toBeUndefined();
    expect(openApiDocument).toEqual(document);
  });
});
