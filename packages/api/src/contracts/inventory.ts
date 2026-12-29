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

export const InventoryPackagingTypeSchema = z.enum(["closed_packaging", "loose_units"]);
export type InventoryPackagingType = z.infer<typeof InventoryPackagingTypeSchema>;

export const InventoryVariantAttributeSchema = z
  .object({
    name: z.string().min(1),
    value: z.string().min(1),
  })
  .strict()
  .openapi("InventoryVariantAttribute");

export type InventoryVariantAttribute = z.infer<typeof InventoryVariantAttributeSchema>;

export const InventoryStockResponseSchema = z
  .object({
    presentationId: InventoryIdSchema,
    onHand: InventoryNonNegativeIntegerSchema,
    reserved: InventoryNonNegativeIntegerSchema,
    available: InventoryNonNegativeIntegerSchema,
    productId: InventoryIdSchema,
    productName: z.string().min(1),
    variantId: InventoryIdSchema,
    variantAttributes: z.array(InventoryVariantAttributeSchema),
    packagingType: InventoryPackagingTypeSchema,
    unitsPerPresentation: InventoryQuantitySchema,
    soldOnlyComplete: z.boolean(),
    archivedAt: InventoryTimestampSchema.nullable(),
    variantArchivedAt: InventoryTimestampSchema.nullable(),
    productArchivedAt: InventoryTimestampSchema.nullable(),
  })
  .strict()
  .openapi("InventoryStockResponse");

export type InventoryStockResponse = z.infer<typeof InventoryStockResponseSchema>;

export const InventoryStockListResponseSchema = z.array(InventoryStockResponseSchema);

export type InventoryStockListResponse = z.infer<typeof InventoryStockListResponseSchema>;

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

export const InventoryMovementHistoryEntrySchema = z
  .object({
    id: InventoryIdSchema,
    presentationId: InventoryIdSchema,
    kind: InventoryMovementKindSchema,
    direction: InventoryAdjustmentDirectionSchema.nullable(),
    quantity: InventoryQuantitySchema,
    reason: z.string().nullable(),
    openingId: InventoryIdSchema.nullable(),
    createdAt: InventoryTimestampSchema,
  })
  .strict()
  .openapi("InventoryMovementHistoryEntry");

export type InventoryMovementHistoryEntry = z.infer<typeof InventoryMovementHistoryEntrySchema>;

export const InventoryMovementHistoryResponseSchema = z.array(
  InventoryMovementHistoryEntrySchema,
);

export type InventoryMovementHistoryResponse = z.infer<
  typeof InventoryMovementHistoryResponseSchema
>;

export const InventoryPackageOpeningResponseSchema = z
  .object({
    id: InventoryIdSchema,
    sourcePresentationId: InventoryIdSchema,
    targetPresentationId: InventoryIdSchema,
    packagesOpened: InventoryQuantitySchema,
    unitsAdded: InventoryQuantitySchema,
    createdAt: InventoryTimestampSchema,
  })
  .strict()
  .openapi("InventoryPackageOpeningResponse");

export type InventoryPackageOpeningResponse = z.infer<
  typeof InventoryPackageOpeningResponseSchema
>;

export const OpenInventoryPackageBodySchema = z
  .object({
    targetPresentationId: InventoryIdSchema,
    quantity: InventoryQuantitySchema,
  })
  .openapi("InventoryOpenPackageRequest");

export type OpenInventoryPackageBody = z.infer<typeof OpenInventoryPackageBodySchema>;

export const ListInventoryQuerySchema = z.object({
  query: z
    .string()
    .trim()
    .max(100)
    .describe("Case-insensitive match on the product name or attribute values of the same variant")
    .optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .describe("Include archived products, variants and presentations")
    .optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .describe("Maximum number of presentations to return, defaults to 50")
    .optional(),
  after: InventoryIdSchema.describe(
    "Return presentations after this presentation id in listing order",
  ).optional(),
});

export type ListInventoryQuery = z.infer<typeof ListInventoryQuerySchema>;

export const ListInventoryMovementsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .describe("Maximum number of movements to return, defaults to 50")
    .optional(),
  after: InventoryIdSchema.describe(
    "Return movements after this movement id in newest-first order",
  ).optional(),
});

export type ListInventoryMovementsQuery = z.infer<typeof ListInventoryMovementsQuerySchema>;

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
  "idempotency-key": InventoryIdempotencyKeySchema,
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

export const listInventoryStockRoute = {
  method: "get" as const,
  path: "/api/inventory/presentations" as const,
  tags: ["Inventory"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListInventoryQuerySchema,
  },
  responses: {
    200: {
      description: "Stock and metadata for catalog presentations",
      ...jsonContent(InventoryStockListResponseSchema),
    },
    ...inventoryResponses,
  },
} satisfies RouteConfig;

export type ListInventoryStockRoute = typeof listInventoryStockRoute;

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

export const listInventoryMovementsRoute = {
  method: "get" as const,
  path: "/api/inventory/presentations/{presentationId}/movements" as const,
  tags: ["Inventory"],
  security: [{ bearerAuth: [] }],
  request: {
    params: InventoryPresentationParamsSchema,
    query: ListInventoryMovementsQuerySchema,
  },
  responses: {
    200: {
      description: "Stock movement history for a catalog presentation",
      ...jsonContent(InventoryMovementHistoryResponseSchema),
    },
    ...inventoryResponses,
  },
} satisfies RouteConfig;

export type ListInventoryMovementsRoute = typeof listInventoryMovementsRoute;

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

export const openInventoryPackageRoute = {
  method: "post" as const,
  path: "/api/inventory/presentations/{presentationId}/openings" as const,
  tags: ["Inventory"],
  security: [{ bearerAuth: [] }],
  request: {
    params: InventoryPresentationParamsSchema,
    headers: InventoryIdempotencyHeadersSchema,
    body: {
      required: true,
      ...jsonContent(OpenInventoryPackageBodySchema),
    },
  },
  responses: {
    201: {
      description: "Package opening recorded",
      ...jsonContent(InventoryPackageOpeningResponseSchema),
    },
    ...inventoryResponses,
  },
} satisfies RouteConfig;

export type OpenInventoryPackageRoute = typeof openInventoryPackageRoute;
