import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { UnauthorizedResponseSchema } from "./private";

extendZodWithOpenApi(z);

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;
const MAX_EPOCH_MS = 8_640_000_000_000_000;

const OrderIdSchema = z.string().min(1);
const OrderTimestampSchema = z.number().int().min(0).max(MAX_EPOCH_MS);
const OrderQuantitySchema = z.number().int().min(1).max(MAX_SAFE_INTEGER);
const OrderCentavosSchema = z.number().int().min(0).max(MAX_SAFE_INTEGER);
const OrderNameSchema = z.string().trim().min(1).max(200);
const OrderPhoneSchema = z.string().trim().min(1).max(40);
const OrderNitSchema = z.string().trim().min(1).max(30);
const OrderAddressLineSchema = z.string().trim().min(1).max(300);
const OrderMunicipioSchema = z.string().trim().min(1).max(100);
const OrderDepartamentoSchema = z.string().trim().min(1).max(100);
const OrderReferenceSchema = z.string().trim().min(1).max(300);
const OrderReasonSchema = z.string().trim().min(1).max(500);

export const OrderStatusSchema = z.enum([
  "awaiting_payment",
  "payment_review",
  "confirmed",
  "cancelled",
  "expired",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const OrderTaxIdTypeSchema = z.enum(["nit", "consumidor_final"]);
export type OrderTaxIdType = z.infer<typeof OrderTaxIdTypeSchema>;

export const OrderCustomerResponseSchema = z
  .object({
    kind: z.enum(["registered", "guest"]),
    customerId: OrderIdSchema.nullable(),
    addressId: OrderIdSchema.nullable(),
    name: z.string().min(1).max(200),
    phone: z.string().min(1).max(40).nullable(),
    taxIdType: OrderTaxIdTypeSchema,
    taxId: z.string().min(1).max(30).nullable(),
    addressLine: z.string().min(1).max(300),
    municipio: z.string().min(1).max(100).nullable(),
    departamento: z.string().min(1).max(100).nullable(),
    reference: z.string().min(1).max(300).nullable(),
  })
  .strict()
  .openapi("OrderCustomerResponse");

export type OrderCustomerResponse = z.infer<typeof OrderCustomerResponseSchema>;

export const OrderLineResponseSchema = z
  .object({
    id: OrderIdSchema,
    presentationId: OrderIdSchema,
    quantity: OrderQuantitySchema,
    unitPriceCentavos: OrderCentavosSchema,
    lineTotalCentavos: OrderCentavosSchema,
  })
  .strict()
  .openapi("OrderLineResponse");

export type OrderLineResponse = z.infer<typeof OrderLineResponseSchema>;

export const OrderEventResponseSchema = z
  .object({
    id: OrderIdSchema,
    fromStatus: OrderStatusSchema.nullable(),
    toStatus: OrderStatusSchema,
    reason: z.string().max(500).nullable(),
    createdAt: OrderTimestampSchema,
  })
  .strict()
  .openapi("OrderEventResponse");

export type OrderEventResponse = z.infer<typeof OrderEventResponseSchema>;

export const OrderResponseSchema = z
  .object({
    id: OrderIdSchema,
    status: OrderStatusSchema,
    customer: OrderCustomerResponseSchema,
    lines: z.array(OrderLineResponseSchema),
    totalCentavos: OrderCentavosSchema,
    expiresAt: OrderTimestampSchema.nullable(),
    remainingMs: z.number().int().min(0).max(MAX_SAFE_INTEGER).nullable(),
    createdAt: OrderTimestampSchema,
    updatedAt: OrderTimestampSchema,
    events: z.array(OrderEventResponseSchema),
  })
  .strict()
  .openapi("OrderResponse");

export type OrderResponse = z.infer<typeof OrderResponseSchema>;

export const OrderListResponseSchema = z.array(OrderResponseSchema);

export type OrderListResponse = z.infer<typeof OrderListResponseSchema>;

export const OrderSettingsResponseSchema = z
  .object({
    expiryHours: z.number().int().min(1).max(720),
  })
  .strict()
  .openapi("OrderSettingsResponse");

export type OrderSettingsResponse = z.infer<typeof OrderSettingsResponseSchema>;

export const OrderErrorResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("OrderErrorResponse");

export type OrderErrorResponse = z.infer<typeof OrderErrorResponseSchema>;

const GuestOrderCustomerSchema = z
  .object({
    kind: z.literal("guest"),
    name: OrderNameSchema,
    phone: OrderPhoneSchema,
    addressLine: OrderAddressLineSchema,
    municipio: OrderMunicipioSchema.nullable().optional(),
    departamento: OrderDepartamentoSchema.nullable().optional(),
    reference: OrderReferenceSchema.nullable().optional(),
    taxId: OrderNitSchema.nullable().optional(),
  })
  .strict();

const RegisteredOrderCustomerSchema = z
  .object({
    kind: z.literal("registered"),
    customerId: OrderIdSchema,
    addressId: OrderIdSchema,
  })
  .strict();

export const CreateOrderBodySchema = z
  .object({
    customer: z.discriminatedUnion("kind", [
      GuestOrderCustomerSchema,
      RegisteredOrderCustomerSchema,
    ]),
    lines: z
      .array(
        z
          .object({
            presentationId: OrderIdSchema,
            quantity: OrderQuantitySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.lines.map((line) => line.presentationId)).size === value.lines.length,
  );

export type CreateOrderBody = z.infer<typeof CreateOrderBodySchema>;

export const RejectOrderPaymentBodySchema = z
  .object({
    reason: OrderReasonSchema,
  })
  .strict();

export type RejectOrderPaymentBody = z.infer<typeof RejectOrderPaymentBodySchema>;

export const CancelOrderBodySchema = z
  .object({
    reason: OrderReasonSchema,
  })
  .strict();

export type CancelOrderBody = z.infer<typeof CancelOrderBodySchema>;

export const UpdateOrderSettingsBodySchema = z
  .object({
    expiryHours: z.number().int().min(1).max(720),
  })
  .strict();

export type UpdateOrderSettingsBody = z.infer<typeof UpdateOrderSettingsBodySchema>;

export const ListOrdersQuerySchema = z.object({
  status: OrderStatusSchema.describe("Filter orders by status").optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .describe("Maximum number of orders to return, defaults to 50")
    .optional(),
  after: OrderIdSchema.describe(
    "Return orders after this order id in newest-first order",
  ).optional(),
});

export type ListOrdersQuery = z.infer<typeof ListOrdersQuerySchema>;

export const OrderParamsSchema = z.object({
  orderId: OrderIdSchema,
});

export const OrderIdempotencyHeadersSchema = z.object({
  "idempotency-key": z.uuid(),
});

const jsonContent = <S extends z.ZodType>(schema: S) => ({
  content: {
    "application/json": {
      schema,
    },
  },
});

const errorResponse = (description: string) => ({
  description,
  ...jsonContent(OrderErrorResponseSchema),
});

const unauthorizedResponse = () => ({
  description: "Authentication required",
  ...jsonContent(UnauthorizedResponseSchema),
});

const orderResponses = {
  400: errorResponse("Invalid request"),
  401: unauthorizedResponse(),
  403: errorResponse("Permission denied"),
  404: errorResponse("Order or referenced record not found"),
  409: errorResponse("Order state conflict"),
  500: errorResponse("Internal server error"),
};

export const listOrdersRoute = {
  method: "get" as const,
  path: "/api/orders" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListOrdersQuerySchema,
  },
  responses: {
    200: {
      description: "Orders matching the bounded query",
      ...jsonContent(OrderListResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type ListOrdersRoute = typeof listOrdersRoute;

export const createOrderRoute = {
  method: "post" as const,
  path: "/api/orders" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    headers: OrderIdempotencyHeadersSchema,
    body: {
      required: true,
      ...jsonContent(CreateOrderBodySchema),
    },
  },
  responses: {
    201: {
      description: "Order created with reserved stock",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type CreateOrderRoute = typeof createOrderRoute;

export const getOrderSettingsRoute = {
  method: "get" as const,
  path: "/api/orders/settings" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Current order expiry setting",
      ...jsonContent(OrderSettingsResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type GetOrderSettingsRoute = typeof getOrderSettingsRoute;

export const updateOrderSettingsRoute = {
  method: "put" as const,
  path: "/api/orders/settings" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(UpdateOrderSettingsBodySchema),
    },
  },
  responses: {
    200: {
      description: "Updated order expiry setting",
      ...jsonContent(OrderSettingsResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type UpdateOrderSettingsRoute = typeof updateOrderSettingsRoute;

export const getOrderRoute = {
  method: "get" as const,
  path: "/api/orders/{orderId}" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    params: OrderParamsSchema,
  },
  responses: {
    200: {
      description: "Order with lines and history",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type GetOrderRoute = typeof getOrderRoute;

export const submitOrderPaymentReviewRoute = {
  method: "post" as const,
  path: "/api/orders/{orderId}/payment-review" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    params: OrderParamsSchema,
  },
  responses: {
    200: {
      description: "Order submitted to payment review",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type SubmitOrderPaymentReviewRoute = typeof submitOrderPaymentReviewRoute;

export const approveOrderPaymentRoute = {
  method: "post" as const,
  path: "/api/orders/{orderId}/payment-approval" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    params: OrderParamsSchema,
  },
  responses: {
    200: {
      description: "Order payment approved",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type ApproveOrderPaymentRoute = typeof approveOrderPaymentRoute;

export const rejectOrderPaymentRoute = {
  method: "post" as const,
  path: "/api/orders/{orderId}/payment-rejection" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    params: OrderParamsSchema,
    body: {
      required: true,
      ...jsonContent(RejectOrderPaymentBodySchema),
    },
  },
  responses: {
    200: {
      description: "Order payment rejected",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type RejectOrderPaymentRoute = typeof rejectOrderPaymentRoute;

export const cancelOrderRoute = {
  method: "post" as const,
  path: "/api/orders/{orderId}/cancellation" as const,
  tags: ["Orders"],
  security: [{ bearerAuth: [] }],
  request: {
    params: OrderParamsSchema,
    body: {
      required: true,
      ...jsonContent(CancelOrderBodySchema),
    },
  },
  responses: {
    200: {
      description: "Order cancelled and its reservation released",
      ...jsonContent(OrderResponseSchema),
    },
    ...orderResponses,
  },
} satisfies RouteConfig;

export type CancelOrderRoute = typeof cancelOrderRoute;
