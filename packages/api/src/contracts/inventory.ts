import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { UnauthorizedResponseSchema } from "./private";

extendZodWithOpenApi(z);

const InventoryIdSchema = z.string().min(1);
const InventoryQuantitySchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const InventoryNonNegativeIntegerSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const InventoryTimestampSchema = z.number().int().min(0);
const InventoryReasonSchema = z.string().trim().min(1);
const InventoryIdempotencyKeySchema = z.uuid();

export const InventoryMovementKindSchema = z.enum([
  "receipt",
  "adjustment",
  "reservation",
  "reservation_release",
]);
export type InventoryMovementKind = z.infer<typeof InventoryMovementKindSchema>;

export const InventoryAdjustmentDirectionSchema = z.enum(["increase", "decrease"]);
export type InventoryAdjustmentDirection = z.infer<typeof InventoryAdjustmentDirectionSchema>;

export const InventoryStockResponseSchema = z
  .object({
    presentationId: InventoryIdSchema,
    onHand: InventoryNonNegativeIntegerSchema,
    reserved: InventoryNonNegativeIntegerSchema,
    available: InventoryNonNegativeIntegerSchema,
  })
  .strict()
  .openapi("InventoryStockResponse");

export type InventoryStockResponse = z.infer<typeof InventoryStockResponseSchema>;

export const InventoryMovementResponseSchema = z
  .object({
    id: InventoryIdSchema,
    presentationId: InventoryIdSchema,
    kind: InventoryMovementKindSchema,
    direction: InventoryAdjustmentDirectionSchema.nullable(),
    quantity: InventoryQuantitySchema,
    reason: z.string().nullable(),
    actorId: z.string().nullable(),
    createdAt: InventoryTimestampSchema,
  })
  .strict()
  .openapi("InventoryMovementResponse");

export type InventoryMovementResponse = z.infer<typeof InventoryMovementResponseSchema>;

export const InventoryErrorResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("InventoryErrorResponse");

export type InventoryErrorResponse = z.infer<typeof InventoryErrorResponseSchema>;

export const InventoryPresentationParamsSchema = z.object({
  presentationId: InventoryIdSchema,
});

export const InventoryIdempotencyHeadersSchema = z.object({
  "Idempotency-Key": InventoryIdempotencyKeySchema,
});

const movementBase = {
  quantity: InventoryQuantitySchema,
  reason: InventoryReasonSchema.optional(),
};

export const RecordInventoryMovementBodySchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("receipt"), ...movementBase }),
    z.object({
      kind: z.literal("adjustment"),
      ...movementBase,
      direction: InventoryAdjustmentDirectionSchema,
      reason: InventoryReasonSchema,
    }),
    z.object({ kind: z.literal("reservation"), ...movementBase }),
    z.object({ kind: z.literal("reservation_release"), ...movementBase }),
  ])
  .openapi("InventoryRecordMovementRequest");

export type RecordInventoryMovementBody = z.infer<typeof RecordInventoryMovementBodySchema>;

const jsonContent = <S extends z.ZodType>(schema: S) => ({
  content: {
    "application/json": {
      schema,
    },
  },
});

const errorResponse = (description: string) => ({
  description,
  ...jsonContent(InventoryErrorResponseSchema),
});

const unauthorizedResponse = () => ({
  description: "Authentication required",
  ...jsonContent(UnauthorizedResponseSchema),
});

const inventoryResponses = {
  400: errorResponse("Invalid request"),
  401: unauthorizedResponse(),
  403: errorResponse("Permission denied"),
  404: errorResponse("Inventory presentation not found"),
  409: errorResponse("Inventory state conflict"),
  500: errorResponse("Internal server error"),
};

export const getInventoryStockRoute = {
  method: "get" as const,
  path: "/api/inventory/presentations/{presentationId}/stock" as const,
  tags: ["Inventory"],
  security: [{ bearerAuth: [] }],
  request: {
    params: InventoryPresentationParamsSchema,
  },
  responses: {
    200: {
      description: "Stock totals for a catalog presentation",
      ...jsonContent(InventoryStockResponseSchema),
    },
    ...inventoryResponses,
  },
} satisfies RouteConfig;

export type GetInventoryStockRoute = typeof getInventoryStockRoute;

export const recordInventoryMovementRoute = {
  method: "post" as const,
  path: "/api/inventory/presentations/{presentationId}/movements" as const,
  tags: ["Inventory"],
  security: [{ bearerAuth: [] }],
  request: {
    params: InventoryPresentationParamsSchema,
    headers: InventoryIdempotencyHeadersSchema,
    body: {
      required: true,
      ...jsonContent(RecordInventoryMovementBodySchema),
    },
  },
  responses: {
    201: {
      description: "Stock movement recorded",
      ...jsonContent(InventoryMovementResponseSchema),
    },
    ...inventoryResponses,
  },
} satisfies RouteConfig;

export type RecordInventoryMovementRoute = typeof recordInventoryMovementRoute;
