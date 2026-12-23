import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import { catalogPresentation, catalogProduct, catalogVariant } from "../catalog/schema";
import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import { customer, customerDeliveryAddress } from "../customers/schema";
import {
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import {
  isInventoryError,
  releaseStockInTransaction,
  reserveStockInTransaction,
  type InventoryErrorCode,
} from "../inventory/inventory";
import {
  orderSettings,
  salesOrder,
  salesOrderEvent,
  salesOrderIdempotency,
  salesOrderLine,
} from "./schema";

export const ORDER_STATUSES = [
  "awaiting_payment",
  "payment_review",
  "confirmed",
  "cancelled",
  "expired",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_TAX_ID_TYPES = ["nit", "consumidor_final"] as const;
export type OrderTaxIdType = (typeof ORDER_TAX_ID_TYPES)[number];

export const ORDER_LIST_DEFAULT_LIMIT = 50;
export const ORDER_LIST_MAX_LIMIT = 100;
export const DEFAULT_ORDER_EXPIRY_HOURS = 24;

export const ORDER_ERROR_CODES = [
  "INVALID_INPUT",
  "INVALID_DATABASE_PATH",
  "PRESENTATION_NOT_FOUND",
  "PRESENTATION_ARCHIVED",
  "PRICE_MISSING",
  "INSUFFICIENT_AVAILABLE",
  "TOTAL_OUT_OF_RANGE",
  "CUSTOMER_NOT_FOUND",
  "CUSTOMER_ARCHIVED",
  "ADDRESS_NOT_FOUND",
  "ADDRESS_ARCHIVED",
  "ORDER_NOT_FOUND",
  "ORDER_STATE_CONFLICT",
  "ORDER_EXPIRED",
  "ORDER_CANCELLATION_FORBIDDEN",
  "IDEMPOTENCY_KEY_CONFLICT",
  "RELEASE_EXCEEDS_RESERVED",
  "FOREIGN_KEYS_DISABLED",
  "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<OrderErrorCode, string> = {
  INVALID_INPUT: "Invalid order operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  PRESENTATION_NOT_FOUND: "Catalog presentation not found",
  PRESENTATION_ARCHIVED: "Catalog presentation is archived",
  PRICE_MISSING: "Catalog presentation has no selling price",
  INSUFFICIENT_AVAILABLE: "Available stock cannot cover the order line",
  TOTAL_OUT_OF_RANGE: "Order total exceeds the safe integer range",
  CUSTOMER_NOT_FOUND: "Customer not found",
  CUSTOMER_ARCHIVED: "Customer is archived",
  ADDRESS_NOT_FOUND: "Customer delivery address not found",
  ADDRESS_ARCHIVED: "Customer delivery address is archived",
  ORDER_NOT_FOUND: "Order not found",
  ORDER_STATE_CONFLICT: "Order state does not allow this operation",
  ORDER_EXPIRED: "Order deadline has passed",
  ORDER_CANCELLATION_FORBIDDEN: "Cancellation beyond awaiting payment requires permission",
  IDEMPOTENCY_KEY_CONFLICT: "Idempotency key already used with a different request",
  RELEASE_EXCEEDS_RESERVED: "Release exceeds currently reserved stock",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Order operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Order persistence failed",
};

export class OrderError extends Error {
  readonly code: OrderErrorCode;
  constructor(code: OrderErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "OrderError";
    this.code = code;
  }
}

export const isOrderError = (error: unknown): error is OrderError =>
  error instanceof OrderError;

const INVENTORY_TO_ORDER_CODE: Partial<Record<InventoryErrorCode, OrderErrorCode>> = {
  INVALID_INPUT: "INVALID_INPUT",
  INVALID_DATABASE_PATH: "INVALID_DATABASE_PATH",
  PRESENTATION_NOT_FOUND: "PRESENTATION_NOT_FOUND",
  PRESENTATION_ARCHIVED: "PRESENTATION_ARCHIVED",
  INSUFFICIENT_AVAILABLE: "INSUFFICIENT_AVAILABLE",
  RELEASE_EXCEEDS_RESERVED: "RELEASE_EXCEEDS_RESERVED",
  IDEMPOTENCY_KEY_CONFLICT: "IDEMPOTENCY_KEY_CONFLICT",
  FOREIGN_KEYS_DISABLED: "FOREIGN_KEYS_DISABLED",
  CONCURRENCY_CONFLICT: "CONCURRENCY_CONFLICT",
  PERSISTENCE_FAILED: "PERSISTENCE_FAILED",
};

const mapError = (error: unknown): OrderError => {
  if (isOrderError(error)) return error;
  if (isInventoryError(error)) {
    const mapped = INVENTORY_TO_ORDER_CODE[error.code];
    if (mapped !== undefined) return new OrderError(mapped);
  }
  if (isDatabaseConcurrencyConflict(error)) return new OrderError("CONCURRENCY_CONFLICT");
  return new OrderError("PERSISTENCE_FAILED");
};

const withOrdersWriteTransaction = <
  TSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<TResult>,
): Promise<TResult> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new OrderError(code),
      mapError,
      serialization: "queue",
    },
    work,
  );

const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new OrderError(code));
};

const TimestampSchema = UtcEpochMsSchema.min(0);
const NameSchema = z.string().trim().min(1).max(200);
const PhoneSchema = z.string().trim().min(1).max(40);
const NitSchema = z.string().trim().min(1).max(30);
const AddressLineSchema = z.string().trim().min(1).max(300);
const MunicipioSchema = z.string().trim().min(1).max(100);
const DepartamentoSchema = z.string().trim().min(1).max(100);
const ReferenceSchema = z.string().trim().min(1).max(300);
const QuantitySchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const OrderStatusSchema = z.enum(ORDER_STATUSES);

const RegisteredCustomerSchema = z.object({
  kind: z.literal("registered"),
  customerId: OpaqueIdSchema,
  addressId: OpaqueIdSchema,
});

const GuestCustomerSchema = z.object({
  kind: z.literal("guest"),
  name: NameSchema,
  phone: PhoneSchema,
  addressLine: AddressLineSchema,
  municipio: MunicipioSchema.nullable().optional(),
  departamento: DepartamentoSchema.nullable().optional(),
  reference: ReferenceSchema.nullable().optional(),
  taxId: NitSchema.nullable().optional(),
});

const CreateOrderSchema = z
  .object({
    idempotencyKey: OpaqueIdSchema.transform((value) => value.toLowerCase()),
    actorId: z.string().trim().min(1),
    customer: z.discriminatedUnion("kind", [
      RegisteredCustomerSchema,
      GuestCustomerSchema,
    ]),
    lines: z
      .array(
        z.object({
          presentationId: OpaqueIdSchema,
          quantity: QuantitySchema,
        }),
      )
      .min(1)
      .max(100),
    now: TimestampSchema.optional(),
  })
  .refine(
    (value) =>
      new Set(value.lines.map((line) => line.presentationId)).size ===
      value.lines.length,
  );

const ListOrdersSchema = z
  .object({
    status: OrderStatusSchema.optional(),
    limit: z.number().int().min(1).max(ORDER_LIST_MAX_LIMIT).optional(),
    after: OpaqueIdSchema.optional(),
  })
  .optional();

const UpdateOrderSettingsSchema = z.object({
  expiryHours: z.number().int().min(1).max(720),
  now: TimestampSchema.optional(),
});

const OrderActorSchema = z.string().trim().min(1);
const OrderReasonSchema = z.string().trim().min(1).max(500);
const OrderTransitionSchema = z.object({
  orderId: OpaqueIdSchema,
  actorId: OrderActorSchema,
  now: TimestampSchema.optional(),
});
const RejectOrderPaymentSchema = OrderTransitionSchema.extend({
  reason: OrderReasonSchema,
});
const CancelOrderSchema = OrderTransitionSchema.extend({
  reason: OrderReasonSchema,
  canCancelBeyondAwaitingPayment: z.boolean(),
});
const ExpireOverdueOrdersSchema = z
  .object({ now: TimestampSchema.optional() })
  .optional();

export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;
export type ListOrdersInput = z.infer<typeof ListOrdersSchema>;
export type UpdateOrderSettingsInput = z.infer<typeof UpdateOrderSettingsSchema>;
export type OrderTransitionInput = z.infer<typeof OrderTransitionSchema>;
export type RejectOrderPaymentInput = z.infer<typeof RejectOrderPaymentSchema>;
export type CancelOrderInput = z.infer<typeof CancelOrderSchema>;
export type ExpireOverdueOrdersInput = z.infer<typeof ExpireOverdueOrdersSchema>;

export interface ExpireOverdueOrdersResult {
  expired: string[];
  failed: string[];
}

export interface OrderCustomerView {
  kind: "registered" | "guest";
  customerId: string | null;
  addressId: string | null;
  name: string;
  phone: string | null;
  taxIdType: OrderTaxIdType;
  taxId: string | null;
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
}

export interface OrderLineView {
  id: string;
  presentationId: string;
  quantity: number;
  unitPriceCentavos: number;
  lineTotalCentavos: number;
}

export interface OrderEventView {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  reason: string | null;
  createdAt: number;
}

export interface OrderView {
  id: string;
  status: OrderStatus;
  customer: OrderCustomerView;
  lines: OrderLineView[];
  totalCentavos: number;
  expiresAt: number | null;
  remainingMs: number | null;
  createdAt: number;
  updatedAt: number;
  events: OrderEventView[];
}

export interface OrderSettingsView {
  expiryHours: number;
}

type OrderRow = typeof salesOrder.$inferSelect;
type OrderLineRow = typeof salesOrderLine.$inferSelect;
type OrderEventRow = typeof salesOrderEvent.$inferSelect;
type ReadExecutor<TSchema extends Record<string, unknown>> =
  | Database<TSchema>
  | DatabaseTransaction<TSchema>;

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new OrderError("INVALID_INPUT");
  return result.data;
};

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

const readOrderCustomer = (row: OrderRow): OrderCustomerView => ({
  kind: row.customerId === null ? "guest" : "registered",
  customerId: row.customerId,
  addressId: row.customerAddressId,
  name: row.customerName,
  phone: row.customerPhone,
  taxIdType: row.customerTaxIdType as OrderTaxIdType,
  taxId: row.customerTaxId,
  addressLine: row.addressLine,
  municipio: row.addressMunicipio,
  departamento: row.addressDepartamento,
  reference: row.addressReference,
});

const readOrderLine = (row: Pick<
  OrderLineRow,
  "id" | "presentationId" | "quantity" | "unitPriceCentavos" | "lineTotalCentavos"
>): OrderLineView => ({
  id: row.id,
  presentationId: row.presentationId,
  quantity: row.quantity,
  unitPriceCentavos: row.unitPriceCentavos,
  lineTotalCentavos: row.lineTotalCentavos,
});

const readOrderEvent = (row: Pick<
  OrderEventRow,
  "id" | "fromStatus" | "toStatus" | "reason" | "createdAt"
>): OrderEventView => ({
  id: row.id,
  fromStatus: row.fromStatus === null ? null : (row.fromStatus as OrderStatus),
  toStatus: row.toStatus as OrderStatus,
  reason: row.reason,
  createdAt: row.createdAt.getTime(),
});

const buildOrderView = (
  row: OrderRow,
  lines: OrderLineView[],
  events: OrderEventView[],
): OrderView => ({
  id: row.id,
  status: row.status as OrderStatus,
  customer: readOrderCustomer(row),
  lines,
  totalCentavos: row.totalCentavos,
  expiresAt: row.expiresAt === null ? null : row.expiresAt.getTime(),
  remainingMs: row.remainingMs,
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
  events,
});

const lineSelection = {
  id: salesOrderLine.id,
  presentationId: salesOrderLine.presentationId,
  quantity: salesOrderLine.quantity,
  unitPriceCentavos: salesOrderLine.unitPriceCentavos,
  lineTotalCentavos: salesOrderLine.lineTotalCentavos,
};

const eventSelection = {
  id: salesOrderEvent.id,
  orderId: salesOrderEvent.orderId,
  fromStatus: salesOrderEvent.fromStatus,
  toStatus: salesOrderEvent.toStatus,
  reason: salesOrderEvent.reason,
  createdAt: salesOrderEvent.createdAt,
};

const readOrderByIdWithExecutor = async <TSchema extends Record<string, unknown>>(
  executor: ReadExecutor<TSchema>,
  orderId: string,
): Promise<OrderView | null> => {
  const [row] = await executor
    .select()
    .from(salesOrder)
    .where(eq(salesOrder.id, orderId));
  if (row === undefined) return null;
  const lineRows = await executor
    .select(lineSelection)
    .from(salesOrderLine)
    .where(eq(salesOrderLine.orderId, orderId))
    .orderBy(asc(salesOrderLine.position), asc(salesOrderLine.id));
  const eventRows = await executor
    .select({
      id: salesOrderEvent.id,
      fromStatus: salesOrderEvent.fromStatus,
      toStatus: salesOrderEvent.toStatus,
      reason: salesOrderEvent.reason,
      createdAt: salesOrderEvent.createdAt,
    })
    .from(salesOrderEvent)
    .where(eq(salesOrderEvent.orderId, orderId))
    .orderBy(asc(salesOrderEvent.position), asc(salesOrderEvent.id));
  return buildOrderView(
    row,
    lineRows.map(readOrderLine),
    eventRows.map(readOrderEvent),
  );
};

interface AppendOrderEventInput {
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorId: string | null;
  reason: string | null;
  createdAt: number;
}

const appendOrderEvent = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  input: AppendOrderEventInput,
): Promise<OrderEventView> => {
  const [lastEvent] = await transaction
    .select({ position: salesOrderEvent.position })
    .from(salesOrderEvent)
    .where(eq(salesOrderEvent.orderId, input.orderId))
    .orderBy(desc(salesOrderEvent.position))
    .limit(1);
  const position = (lastEvent?.position ?? 0) + 1;
  const id = randomUUID();
  await transaction.insert(salesOrderEvent).values({
    id,
    orderId: input.orderId,
    position,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    actorId: input.actorId,
    reason: input.reason,
    createdAt: new Date(input.createdAt),
  });
  return {
    id,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    reason: input.reason,
    createdAt: input.createdAt,
  };
};

interface OrderTransitionPlan {
  toStatus: OrderStatus;
  actorId: string | null;
  reason: string | null;
  expiresAt: Date | null;
  remainingMs: number | null;
  releaseStock: boolean;
}

interface OrderVersionSnapshot {
  status: OrderStatus;
  lastEventPosition: number;
}

const readOrderVersionSnapshot = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  orderId: string,
): Promise<OrderVersionSnapshot | null> => {
  const [orderRows, eventRows] = await db.batch([
    db
      .select({ status: salesOrder.status })
      .from(salesOrder)
      .where(eq(salesOrder.id, orderId)),
    db
      .select({ position: salesOrderEvent.position })
      .from(salesOrderEvent)
      .where(eq(salesOrderEvent.orderId, orderId))
      .orderBy(desc(salesOrderEvent.position))
      .limit(1),
  ]);
  const row = orderRows[0];
  if (row === undefined) return null;
  return {
    status: row.status as OrderStatus,
    lastEventPosition: eventRows[0]?.position ?? 0,
  };
};

const applyOrderTransitionInTransaction = async <
  TSchema extends Record<string, unknown>,
>(
  transaction: DatabaseTransaction<TSchema>,
  orderId: string,
  now: number,
  planFor: (row: OrderRow) => OrderTransitionPlan | null,
  expected?: OrderVersionSnapshot | null,
): Promise<OrderView | null> => {
  const [row] = await transaction
    .select()
    .from(salesOrder)
    .where(eq(salesOrder.id, orderId));
  if (row === undefined) throw new OrderError("ORDER_NOT_FOUND");
  if (expected !== undefined) {
    if (expected === null || row.status !== expected.status) {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
    const [lastEvent] = await transaction
      .select({ position: salesOrderEvent.position })
      .from(salesOrderEvent)
      .where(eq(salesOrderEvent.orderId, orderId))
      .orderBy(desc(salesOrderEvent.position))
      .limit(1);
    if ((lastEvent?.position ?? 0) !== expected.lastEventPosition) {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
  }
  const plan = planFor(row);
  if (plan === null) return null;
  if (plan.releaseStock) {
    const lineRows = await transaction
      .select({
        presentationId: salesOrderLine.presentationId,
        quantity: salesOrderLine.quantity,
      })
      .from(salesOrderLine)
      .where(eq(salesOrderLine.orderId, orderId))
      .orderBy(asc(salesOrderLine.position), asc(salesOrderLine.id));
    for (const line of lineRows) {
      await releaseStockInTransaction(transaction, {
        movementId: randomUUID(),
        presentationId: line.presentationId,
        quantity: line.quantity,
        reason: plan.reason,
        actorId: plan.actorId,
        orderId,
        createdAt: now,
      });
    }
  }
  const updatedAt = Math.max(now, row.createdAt.getTime());
  const update = await transaction
    .update(salesOrder)
    .set({
      status: plan.toStatus,
      expiresAt: plan.expiresAt,
      remainingMs: plan.remainingMs,
      updatedAt: new Date(updatedAt),
    })
    .where(
      and(
        eq(salesOrder.id, orderId),
        eq(salesOrder.status, expected?.status ?? (row.status as OrderStatus)),
      ),
    );
  if (update.rowsAffected !== 1) {
    throw new OrderError(
      expected === undefined ? "PERSISTENCE_FAILED" : "ORDER_STATE_CONFLICT",
    );
  }
  await appendOrderEvent(transaction, {
    orderId,
    fromStatus: row.status as OrderStatus,
    toStatus: plan.toStatus,
    actorId: plan.actorId,
    reason: plan.reason,
    createdAt: now,
  });
  return readOrderByIdWithExecutor(transaction, orderId);
};

const expireOrderInTransaction = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  orderId: string,
  now: number,
): Promise<OrderView | null> =>
  applyOrderTransitionInTransaction(transaction, orderId, now, (row) => {
    if (row.status !== "awaiting_payment") return null;
    if (row.expiresAt === null) return null;
    if (now < row.expiresAt.getTime()) return null;
    return {
      toStatus: "expired",
      actorId: null,
      reason: null,
      expiresAt: null,
      remainingMs: null,
      releaseStock: true,
    };
  });

const runOrderTransition = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  orderId: string,
  now: number,
  planFor: (row: OrderRow) => OrderTransitionPlan | null,
): Promise<OrderView> => {
  let snapshot: OrderVersionSnapshot | null;
  try {
    snapshot = await readOrderVersionSnapshot(db, orderId);
  } catch (error) {
    throw mapError(error);
  }
  const result = await withOrdersWriteTransaction(db, (transaction) =>
    applyOrderTransitionInTransaction(transaction, orderId, now, planFor, snapshot),
  );
  if (result === null) throw new OrderError("ORDER_STATE_CONFLICT");
  return result;
};

const readExpiryHours = async <TSchema extends Record<string, unknown>>(
  executor: ReadExecutor<TSchema>,
): Promise<number> => {
  const [row] = await executor
    .select({ expiryHours: orderSettings.expiryHours })
    .from(orderSettings)
    .where(eq(orderSettings.singleton, 1));
  return row?.expiryHours ?? DEFAULT_ORDER_EXPIRY_HOURS;
};

const matchesCreateRequest = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  existing: OrderView,
  data: CreateOrderInput,
): Promise<boolean> => {
  if (existing.lines.length !== data.lines.length) return false;
  for (let index = 0; index < data.lines.length; index += 1) {
    const line = existing.lines[index];
    const requested = data.lines[index];
    if (
      line === undefined ||
      requested === undefined ||
      line.presentationId !== requested.presentationId ||
      line.quantity !== requested.quantity
    ) {
      return false;
    }
  }
  const [creationEvent] = await transaction
    .select({ actorId: salesOrderEvent.actorId })
    .from(salesOrderEvent)
    .where(
      and(
        eq(salesOrderEvent.orderId, existing.id),
        eq(salesOrderEvent.position, 1),
        isNull(salesOrderEvent.fromStatus),
      ),
    )
    .limit(1);
  if (creationEvent?.actorId !== data.actorId) return false;
  const customerSnapshot = existing.customer;
  if (data.customer.kind === "registered") {
    return (
      customerSnapshot.kind === "registered" &&
      customerSnapshot.customerId === data.customer.customerId &&
      customerSnapshot.addressId === data.customer.addressId
    );
  }
  const taxId = data.customer.taxId ?? null;
  const taxIdType = taxId === null ? "consumidor_final" : "nit";
  return (
    customerSnapshot.kind === "guest" &&
    customerSnapshot.customerId === null &&
    customerSnapshot.addressId === null &&
    customerSnapshot.name === data.customer.name &&
    customerSnapshot.phone === data.customer.phone &&
    customerSnapshot.taxIdType === taxIdType &&
    customerSnapshot.taxId === taxId &&
    customerSnapshot.addressLine === data.customer.addressLine &&
    customerSnapshot.municipio === (data.customer.municipio ?? null) &&
    customerSnapshot.departamento === (data.customer.departamento ?? null) &&
    customerSnapshot.reference === (data.customer.reference ?? null)
  );
};

interface ResolvedCustomer {
  customerId: string | null;
  addressId: string | null;
  name: string;
  phone: string | null;
  taxIdType: OrderTaxIdType;
  taxId: string | null;
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
}

const resolveCustomer = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  input: CreateOrderInput["customer"],
): Promise<ResolvedCustomer> => {
  if (input.kind === "guest") {
    const taxId = input.taxId ?? null;
    return {
      customerId: null,
      addressId: null,
      name: input.name,
      phone: input.phone,
      taxIdType: taxId === null ? "consumidor_final" : "nit",
      taxId,
      addressLine: input.addressLine,
      municipio: input.municipio ?? null,
      departamento: input.departamento ?? null,
      reference: input.reference ?? null,
    };
  }
  const [customerRow] = await transaction
    .select({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      taxIdType: customer.taxIdType,
      taxId: customer.taxId,
      archivedAt: customer.archivedAt,
    })
    .from(customer)
    .where(eq(customer.id, input.customerId));
  if (customerRow === undefined) throw new OrderError("CUSTOMER_NOT_FOUND");
  if (customerRow.archivedAt !== null) throw new OrderError("CUSTOMER_ARCHIVED");
  const [addressRow] = await transaction
    .select({
      id: customerDeliveryAddress.id,
      addressLine: customerDeliveryAddress.addressLine,
      municipio: customerDeliveryAddress.municipio,
      departamento: customerDeliveryAddress.departamento,
      reference: customerDeliveryAddress.reference,
      archivedAt: customerDeliveryAddress.archivedAt,
    })
    .from(customerDeliveryAddress)
    .where(
      and(
        eq(customerDeliveryAddress.id, input.addressId),
        eq(customerDeliveryAddress.customerId, customerRow.id),
      ),
    );
  if (addressRow === undefined) throw new OrderError("ADDRESS_NOT_FOUND");
  if (addressRow.archivedAt !== null) throw new OrderError("ADDRESS_ARCHIVED");
  return {
    customerId: customerRow.id,
    addressId: addressRow.id,
    name: customerRow.name,
    phone: customerRow.phone,
    taxIdType: customerRow.taxIdType as OrderTaxIdType,
    taxId: customerRow.taxId,
    addressLine: addressRow.addressLine,
    municipio: addressRow.municipio,
    departamento: addressRow.departamento,
    reference: addressRow.reference,
  };
};

export const createOrder = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: CreateOrderInput,
): Promise<OrderView> => {
  const data = parseInput(CreateOrderSchema, input);
  const now = data.now ?? Date.now();
  const orderId = randomUUID();
  return withOrdersWriteTransaction(db, async (transaction) => {
    const [existingKey] = await transaction
      .select({ orderId: salesOrderIdempotency.orderId })
      .from(salesOrderIdempotency)
      .where(eq(salesOrderIdempotency.idempotencyKey, data.idempotencyKey));
    if (existingKey !== undefined) {
      const existing = await readOrderByIdWithExecutor(transaction, existingKey.orderId);
      if (existing === null) throw new OrderError("PERSISTENCE_FAILED");
      if (!(await matchesCreateRequest(transaction, existing, data))) {
        throw new OrderError("IDEMPOTENCY_KEY_CONFLICT");
      }
      return existing;
    }
    const presentationIds = data.lines.map((line) => line.presentationId);
    const overdueHoldingRows = await transaction
      .select({ id: salesOrder.id })
      .from(salesOrder)
      .where(
        and(
          eq(salesOrder.status, "awaiting_payment"),
          lte(salesOrder.expiresAt, new Date(now)),
          inArray(
            salesOrder.id,
            transaction
              .select({ orderId: salesOrderLine.orderId })
              .from(salesOrderLine)
              .where(inArray(salesOrderLine.presentationId, presentationIds)),
          ),
        ),
      )
      .orderBy(asc(salesOrder.expiresAt), asc(salesOrder.id));
    for (const overdue of overdueHoldingRows) {
      await expireOrderInTransaction(transaction, overdue.id, now);
    }
    const customerSnapshot = await resolveCustomer(transaction, data.customer);
    const presentationRows = await transaction
      .select({
        id: catalogPresentation.id,
        sellingPriceCentavos: catalogPresentation.sellingPriceCentavos,
        presentationArchivedAt: catalogPresentation.archivedAt,
        variantArchivedAt: catalogVariant.archivedAt,
        productArchivedAt: catalogProduct.archivedAt,
      })
      .from(catalogPresentation)
      .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
      .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
      .where(inArray(catalogPresentation.id, presentationIds));
    const presentationById = new Map(presentationRows.map((row) => [row.id, row]));
    const preparedLines: Array<{
      id: string;
      presentationId: string;
      position: number;
      quantity: number;
      unitPriceCentavos: number;
      lineTotalCentavos: number;
    }> = [];
    let totalBig = 0n;
    for (let index = 0; index < data.lines.length; index += 1) {
      const line = data.lines[index];
      if (line === undefined) throw new OrderError("INVALID_INPUT");
      const presentation = presentationById.get(line.presentationId);
      if (presentation === undefined) throw new OrderError("PRESENTATION_NOT_FOUND");
      if (
        presentation.presentationArchivedAt !== null ||
        presentation.variantArchivedAt !== null ||
        presentation.productArchivedAt !== null
      ) {
        throw new OrderError("PRESENTATION_ARCHIVED");
      }
      if (presentation.sellingPriceCentavos === null) {
        throw new OrderError("PRICE_MISSING");
      }
      const unitPrice = presentation.sellingPriceCentavos;
      const lineTotalBig = BigInt(unitPrice) * BigInt(line.quantity);
      if (lineTotalBig > MAX_SAFE_BIGINT) {
        throw new OrderError("TOTAL_OUT_OF_RANGE");
      }
      totalBig += lineTotalBig;
      if (totalBig > MAX_SAFE_BIGINT) {
        throw new OrderError("TOTAL_OUT_OF_RANGE");
      }
      preparedLines.push({
        id: randomUUID(),
        presentationId: line.presentationId,
        position: index + 1,
        quantity: line.quantity,
        unitPriceCentavos: unitPrice,
        lineTotalCentavos: Number(lineTotalBig),
      });
    }
    const expiryHours = await readExpiryHours(transaction);
    const expiresAtBig = BigInt(now) + BigInt(expiryHours) * BigInt(3_600_000);
    if (expiresAtBig > BigInt(8_640_000_000_000_000)) {
      throw new OrderError("TOTAL_OUT_OF_RANGE");
    }
    const expiresAt = Number(expiresAtBig);
    const totalCentavos = Number(totalBig);
    await transaction.insert(salesOrder).values({
      id: orderId,
      status: "awaiting_payment",
      customerId: customerSnapshot.customerId,
      customerAddressId: customerSnapshot.addressId,
      customerName: customerSnapshot.name,
      customerPhone: customerSnapshot.phone,
      customerTaxIdType: customerSnapshot.taxIdType,
      customerTaxId: customerSnapshot.taxId,
      addressLine: customerSnapshot.addressLine,
      addressMunicipio: customerSnapshot.municipio,
      addressDepartamento: customerSnapshot.departamento,
      addressReference: customerSnapshot.reference,
      totalCentavos,
      expiresAt: new Date(expiresAt),
      remainingMs: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    await transaction.insert(salesOrderLine).values(
      preparedLines.map((line) => ({
        id: line.id,
        orderId,
        presentationId: line.presentationId,
        position: line.position,
        quantity: line.quantity,
        unitPriceCentavos: line.unitPriceCentavos,
        lineTotalCentavos: line.lineTotalCentavos,
      })),
    );
    await appendOrderEvent(transaction, {
      orderId,
      fromStatus: null,
      toStatus: "awaiting_payment",
      actorId: data.actorId,
      reason: null,
      createdAt: now,
    });
    await transaction.insert(salesOrderIdempotency).values({
      idempotencyKey: data.idempotencyKey,
      orderId,
    });
    for (const line of preparedLines) {
      await reserveStockInTransaction(transaction, {
        movementId: randomUUID(),
        presentationId: line.presentationId,
        quantity: line.quantity,
        reason: null,
        actorId: data.actorId,
        orderId,
        createdAt: now,
      });
    }
    const created = await readOrderByIdWithExecutor(transaction, orderId);
    if (created === null) throw new OrderError("PERSISTENCE_FAILED");
    return created;
  });
};

export const submitOrderForPaymentReview = async <
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  input: OrderTransitionInput,
): Promise<OrderView> => {
  const data = parseInput(OrderTransitionSchema, input);
  const now = data.now ?? Date.now();
  return runOrderTransition(db, data.orderId, now, (row) => {
    if (row.status !== "awaiting_payment") {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
    if (row.expiresAt === null) throw new OrderError("PERSISTENCE_FAILED");
    const deadline = row.expiresAt.getTime();
    if (now >= deadline) throw new OrderError("ORDER_EXPIRED");
    return {
      toStatus: "payment_review",
      actorId: data.actorId,
      reason: null,
      expiresAt: null,
      remainingMs: deadline - now,
      releaseStock: false,
    };
  });
};

export const approveOrderPayment = async <
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  input: OrderTransitionInput,
): Promise<OrderView> => {
  const data = parseInput(OrderTransitionSchema, input);
  const now = data.now ?? Date.now();
  return runOrderTransition(db, data.orderId, now, (row) => {
    if (row.status !== "payment_review") {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
    return {
      toStatus: "confirmed",
      actorId: data.actorId,
      reason: null,
      expiresAt: null,
      remainingMs: null,
      releaseStock: false,
    };
  });
};

export const rejectOrderPayment = async <
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  input: RejectOrderPaymentInput,
): Promise<OrderView> => {
  const data = parseInput(RejectOrderPaymentSchema, input);
  const now = data.now ?? Date.now();
  return runOrderTransition(db, data.orderId, now, (row) => {
    if (row.status !== "payment_review") {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
    if (row.remainingMs === null || row.remainingMs <= 0) {
      throw new OrderError("PERSISTENCE_FAILED");
    }
    const createdAt = row.createdAt.getTime();
    const resumedExpiresAt = Math.max(now + row.remainingMs, createdAt + 1);
    return {
      toStatus: "awaiting_payment",
      actorId: data.actorId,
      reason: data.reason,
      expiresAt: new Date(resumedExpiresAt),
      remainingMs: null,
      releaseStock: false,
    };
  });
};

export const cancelOrder = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: CancelOrderInput,
): Promise<OrderView> => {
  const data = parseInput(CancelOrderSchema, input);
  const now = data.now ?? Date.now();
  return runOrderTransition(db, data.orderId, now, (row) => {
    if (row.status === "cancelled" || row.status === "expired") {
      throw new OrderError("ORDER_STATE_CONFLICT");
    }
    if (row.status === "awaiting_payment") {
      if (row.expiresAt === null) throw new OrderError("PERSISTENCE_FAILED");
      if (now >= row.expiresAt.getTime()) throw new OrderError("ORDER_EXPIRED");
    } else if (!data.canCancelBeyondAwaitingPayment) {
      throw new OrderError("ORDER_CANCELLATION_FORBIDDEN");
    }
    return {
      toStatus: "cancelled",
      actorId: data.actorId,
      reason: data.reason,
      expiresAt: null,
      remainingMs: null,
      releaseStock: true,
    };
  });
};

const EXPIRE_SWEEP_BATCH_SIZE = 50;

export const expireOverdueOrders = async <
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  input?: ExpireOverdueOrdersInput,
): Promise<ExpireOverdueOrdersResult> => {
  ensureReadable(db);
  const data = parseInput(ExpireOverdueOrdersSchema, input);
  const now = data?.now ?? Date.now();
  const expired: string[] = [];
  const failed: string[] = [];
  let cursor: { expiresAt: Date; id: string } | null = null;
  for (;;) {
    const conditions: SQL[] = [
      eq(salesOrder.status, "awaiting_payment"),
      lte(salesOrder.expiresAt, new Date(now)),
    ];
    if (cursor !== null) {
      const afterCursor = or(
        gt(salesOrder.expiresAt, cursor.expiresAt),
        and(
          eq(salesOrder.expiresAt, cursor.expiresAt),
          gt(salesOrder.id, cursor.id),
        ),
      );
      if (afterCursor !== undefined) conditions.push(afterCursor);
    }
    let batch: Array<{ id: string; expiresAt: Date | null }>;
    try {
      batch = await db
        .select({ id: salesOrder.id, expiresAt: salesOrder.expiresAt })
        .from(salesOrder)
        .where(and(...conditions))
        .orderBy(asc(salesOrder.expiresAt), asc(salesOrder.id))
        .limit(EXPIRE_SWEEP_BATCH_SIZE);
    } catch (error) {
      throw mapError(error);
    }
    if (batch.length === 0) break;
    for (const row of batch) {
      try {
        const result = await withOrdersWriteTransaction(db, (transaction) =>
          expireOrderInTransaction(transaction, row.id, now),
        );
        if (result !== null) expired.push(row.id);
      } catch {
        failed.push(row.id);
      }
    }
    const last = batch[batch.length - 1];
    if (last === undefined || last.expiresAt === null) break;
    cursor = { expiresAt: last.expiresAt, id: last.id };
  }
  return { expired, failed };
};

export const getOrder = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  orderId: string,
): Promise<OrderView | null> => {
  ensureReadable(db);
  const id = parseInput(OpaqueIdSchema, orderId);
  try {
    const orderQuery = db.select().from(salesOrder).where(eq(salesOrder.id, id));
    const lineQuery = db
      .select(lineSelection)
      .from(salesOrderLine)
      .where(eq(salesOrderLine.orderId, id))
      .orderBy(asc(salesOrderLine.position), asc(salesOrderLine.id));
    const eventQuery = db
      .select({
        id: salesOrderEvent.id,
        fromStatus: salesOrderEvent.fromStatus,
        toStatus: salesOrderEvent.toStatus,
        reason: salesOrderEvent.reason,
        createdAt: salesOrderEvent.createdAt,
      })
      .from(salesOrderEvent)
      .where(eq(salesOrderEvent.orderId, id))
      .orderBy(asc(salesOrderEvent.position), asc(salesOrderEvent.id));
    const [orderRows, lineRows, eventRows] = await db.batch([
      orderQuery,
      lineQuery,
      eventQuery,
    ]);
    const row = orderRows[0];
    if (row === undefined) return null;
    return buildOrderView(
      row,
      lineRows.map(readOrderLine),
      eventRows.map(readOrderEvent),
    );
  } catch (error) {
    throw mapError(error);
  }
};

const buildOrderPageSelection = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  conditions: SQL[],
  limit: number,
) => {
  const query = db.select({ id: salesOrder.id }).from(salesOrder);
  if (conditions.length > 0) query.where(and(...conditions));
  query.orderBy(desc(salesOrder.createdAt), desc(salesOrder.id)).limit(limit);
  return query;
};

const assembleOrders = (
  orderRows: OrderRow[],
  lineRows: Array<Pick<OrderLineRow, "id" | "orderId" | "presentationId" | "quantity" | "unitPriceCentavos" | "lineTotalCentavos">>,
  eventRows: Array<Pick<OrderEventRow, "id" | "orderId" | "fromStatus" | "toStatus" | "reason" | "createdAt">>,
): OrderView[] => {
  const linesByOrder = new Map<string, OrderLineView[]>();
  for (const line of lineRows) {
    const list = linesByOrder.get(line.orderId) ?? [];
    list.push(readOrderLine(line));
    linesByOrder.set(line.orderId, list);
  }
  const eventsByOrder = new Map<string, OrderEventView[]>();
  for (const event of eventRows) {
    const list = eventsByOrder.get(event.orderId) ?? [];
    list.push(readOrderEvent(event));
    eventsByOrder.set(event.orderId, list);
  }
  return orderRows.map((row) =>
    buildOrderView(
      row,
      linesByOrder.get(row.id) ?? [],
      eventsByOrder.get(row.id) ?? [],
    ),
  );
};

export const listOrders = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListOrdersInput,
): Promise<OrderView[]> => {
  ensureReadable(db);
  const data = parseInput(ListOrdersSchema, input);
  const limit = data?.limit ?? ORDER_LIST_DEFAULT_LIMIT;
  const conditions: SQL[] = [];
  if (data?.status !== undefined) {
    conditions.push(eq(salesOrder.status, data.status));
  }
  const after = data?.after;
  if (after !== undefined) {
    const anchorCreatedAt = db
      .select({ value: salesOrder.createdAt })
      .from(salesOrder)
      .where(eq(salesOrder.id, after))
      .limit(1);
    const anchorId = db
      .select({ value: salesOrder.id })
      .from(salesOrder)
      .where(eq(salesOrder.id, after))
      .limit(1);
    const cursorCondition = or(
      lt(salesOrder.createdAt, anchorCreatedAt),
      and(
        eq(salesOrder.createdAt, anchorCreatedAt),
        lt(salesOrder.id, anchorId),
      ),
    );
    if (cursorCondition !== undefined) conditions.push(cursorCondition);
  }
  try {
    const orderQuery = db.select().from(salesOrder);
    if (conditions.length > 0) orderQuery.where(and(...conditions));
    orderQuery.orderBy(desc(salesOrder.createdAt), desc(salesOrder.id)).limit(limit);
    const linesQuery = db
      .select({ ...lineSelection, orderId: salesOrderLine.orderId })
      .from(salesOrderLine)
      .where(inArray(salesOrderLine.orderId, buildOrderPageSelection(db, conditions, limit)))
      .orderBy(
        asc(salesOrderLine.orderId),
        asc(salesOrderLine.position),
        asc(salesOrderLine.id),
      );
    const eventsQuery = db
      .select(eventSelection)
      .from(salesOrderEvent)
      .where(inArray(salesOrderEvent.orderId, buildOrderPageSelection(db, conditions, limit)))
      .orderBy(
        asc(salesOrderEvent.orderId),
        asc(salesOrderEvent.position),
        asc(salesOrderEvent.id),
      );
    if (after === undefined) {
      const [orderRows, lineRows, eventRows] = await db.batch([
        orderQuery,
        linesQuery,
        eventsQuery,
      ]);
      return assembleOrders(orderRows, lineRows, eventRows);
    }
    const [anchorRows, orderRows, lineRows, eventRows] = await db.batch([
      db
        .select({ id: salesOrder.id })
        .from(salesOrder)
        .where(eq(salesOrder.id, after))
        .limit(1),
      orderQuery,
      linesQuery,
      eventsQuery,
    ]);
    if (anchorRows.length === 0) throw new OrderError("INVALID_INPUT");
    return assembleOrders(orderRows, lineRows, eventRows);
  } catch (error) {
    throw mapError(error);
  }
};

export const getOrderSettings = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): Promise<OrderSettingsView> => {
  ensureReadable(db);
  try {
    return { expiryHours: await readExpiryHours(db) };
  } catch (error) {
    throw mapError(error);
  }
};

export const updateOrderSettings = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdateOrderSettingsInput,
): Promise<OrderSettingsView> => {
  const data = parseInput(UpdateOrderSettingsSchema, input);
  const now = data.now ?? Date.now();
  return withOrdersWriteTransaction(db, async (transaction) => {
    const [existing] = await transaction
      .select({ singleton: orderSettings.singleton })
      .from(orderSettings)
      .where(eq(orderSettings.singleton, 1));
    if (existing === undefined) {
      await transaction.insert(orderSettings).values({
        singleton: 1,
        expiryHours: data.expiryHours,
        updatedAt: new Date(now),
      });
    } else {
      const update = await transaction
        .update(orderSettings)
        .set({ expiryHours: data.expiryHours, updatedAt: new Date(now) })
        .where(eq(orderSettings.singleton, 1));
      if (update.rowsAffected !== 1) throw new OrderError("PERSISTENCE_FAILED");
    }
    return { expiryHours: data.expiryHours };
  });
};
