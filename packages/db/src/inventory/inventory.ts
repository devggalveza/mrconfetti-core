import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import { catalogPresentation, catalogProduct, catalogVariant, catalogVariantAttribute, catalogVariantAttributeValue } from "../catalog/schema";
import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import {
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import {
  inventoryMovementIdempotency,
  inventoryPackageOpening,
  inventoryStockMovement,
} from "./schema";
import { matchesSearchWords, parseSearchWords } from "../search";

export const INVENTORY_MOVEMENT_KINDS = [
  "receipt",
  "adjustment",
  "reservation",
  "reservation_release",
] as const;
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number];
export const ADJUSTMENT_DIRECTIONS = ["increase", "decrease"] as const;
export type AdjustmentDirection = (typeof ADJUSTMENT_DIRECTIONS)[number];

export const INVENTORY_ERROR_CODES = [
  "INVALID_INPUT", "INVALID_DATABASE_PATH", "PRESENTATION_NOT_FOUND", "PRESENTATION_ARCHIVED",
  "INSUFFICIENT_AVAILABLE", "ADJUSTMENT_BELOW_RESERVED", "RELEASE_EXCEEDS_RESERVED",
  "OPENING_SOURCE_NOT_OPENABLE", "OPENING_SAME_PRESENTATION", "OPENING_VARIANT_MISMATCH",
  "OPENING_TARGET_INVALID", "OPENING_QUANTITY_OVERFLOW", "OPENING_INSUFFICIENT_AVAILABLE",
  "IDEMPOTENCY_KEY_CONFLICT", "FOREIGN_KEYS_DISABLED", "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type InventoryErrorCode = (typeof INVENTORY_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<InventoryErrorCode, string> = {
  INVALID_INPUT: "Invalid inventory operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  PRESENTATION_NOT_FOUND: "Catalog presentation not found",
  PRESENTATION_ARCHIVED: "Catalog presentation is archived",
  INSUFFICIENT_AVAILABLE: "Available stock cannot cover the reservation",
  ADJUSTMENT_BELOW_RESERVED: "Adjustment would move on-hand stock below reserved stock",
  RELEASE_EXCEEDS_RESERVED: "Release exceeds currently reserved stock",
  OPENING_SOURCE_NOT_OPENABLE: "Source presentation cannot be opened",
  OPENING_SAME_PRESENTATION: "Opening target must differ from the source presentation",
  OPENING_VARIANT_MISMATCH:
    "Opening target must belong to the same variant as the source presentation",
  OPENING_TARGET_INVALID:
    "Opening target must be a loose units presentation with one unit per presentation",
  OPENING_QUANTITY_OVERFLOW: "Package opening units exceed the safe integer range",
  OPENING_INSUFFICIENT_AVAILABLE: "Available stock cannot cover the package opening",
  IDEMPOTENCY_KEY_CONFLICT: "Idempotency key already used with a different request",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Inventory operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Inventory persistence failed",
};

const PACKAGE_OPENING_REASON = "Apertura de empaque";

export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  constructor(code: InventoryErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "InventoryError";
    this.code = code;
  }
}

export const isInventoryError = (error: unknown): error is InventoryError =>
  error instanceof InventoryError;

const TimestampSchema = UtcEpochMsSchema.min(0);
const QuantitySchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const OptionalTextSchema = z.string().trim().min(1).optional();
const BaseMovementFields = {
  presentationId: OpaqueIdSchema,
  idempotencyKey: OpaqueIdSchema.transform((value) => value.toLowerCase()),
  quantity: QuantitySchema,
  reason: OptionalTextSchema,
  actorId: OptionalTextSchema,
  now: TimestampSchema.optional(),
};

const RecordReceiptSchema = z.object({ kind: z.literal("receipt"), ...BaseMovementFields });
const RecordReservationSchema = z.object({ kind: z.literal("reservation"), ...BaseMovementFields });
const RecordReleaseSchema = z.object({
  kind: z.literal("reservation_release"),
  ...BaseMovementFields,
});
const RecordAdjustmentSchema = z.object({
  kind: z.literal("adjustment"),
  ...BaseMovementFields,
  direction: z.enum(ADJUSTMENT_DIRECTIONS),
  reason: z.string().trim().min(1),
});
const RecordStockMovementSchema = z.discriminatedUnion("kind", [
  RecordReceiptSchema,
  RecordAdjustmentSchema,
  RecordReservationSchema,
  RecordReleaseSchema,
]);

const OpenPackageSchema = z.object({
  sourcePresentationId: OpaqueIdSchema,
  targetPresentationId: OpaqueIdSchema,
  idempotencyKey: OpaqueIdSchema.transform((value) => value.toLowerCase()),
  quantity: QuantitySchema,
  actorId: OptionalTextSchema,
  now: TimestampSchema.optional(),
});

export type RecordStockMovementInput = z.infer<typeof RecordStockMovementSchema>;
export type OpenPackageInput = z.infer<typeof OpenPackageSchema>;

export interface PackageOpeningView {
  id: string;
  sourcePresentationId: string;
  targetPresentationId: string;
  packagesOpened: number;
  unitsAdded: number;
  createdAt: number;
}

export interface StockMovementView {
  id: string;
  presentationId: string;
  kind: InventoryMovementKind;
  direction: AdjustmentDirection | null;
  quantity: number;
  reason: string | null;
  actorId: string | null;
  createdAt: number;
}

export interface PresentationStockView {
  presentationId: string;
  onHand: number;
  reserved: number;
  available: number;
}

export interface InventoryStockView extends PresentationStockView {
  productId: string;
  productName: string;
  variantId: string;
  variantAttributes: Array<{ name: string; value: string }>;
  packagingType: "closed_packaging" | "loose_units";
  unitsPerPresentation: number;
  soldOnlyComplete: boolean;
  archivedAt: number | null;
  variantArchivedAt: number | null;
  productArchivedAt: number | null;
}

export interface InventoryMovementHistoryView {
  id: string;
  presentationId: string;
  kind: InventoryMovementKind;
  direction: AdjustmentDirection | null;
  quantity: number;
  reason: string | null;
  openingId: string | null;
  createdAt: number;
}

export const INVENTORY_LIST_DEFAULT_LIMIT = 50;
export const INVENTORY_LIST_MAX_LIMIT = 100;

const InventoryListLimitSchema = z
  .number()
  .int()
  .min(1)
  .max(INVENTORY_LIST_MAX_LIMIT);

const ListInventorySchema = z
  .object({
    query: z.string().trim().max(100).optional(),
    includeArchived: z.boolean().optional(),
    limit: InventoryListLimitSchema.optional(),
    after: OpaqueIdSchema.optional(),
  })
  .optional();

const ListInventoryMovementsSchema = z
  .object({
    limit: InventoryListLimitSchema.optional(),
    after: OpaqueIdSchema.optional(),
  })
  .optional();

export type ListInventoryInput = z.infer<typeof ListInventorySchema>;
export type ListInventoryMovementsInput = z.infer<typeof ListInventoryMovementsSchema>;

type ReadExecutor<TSchema extends Record<string, unknown>> =
  | Database<TSchema>
  | DatabaseTransaction<TSchema>;

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new InventoryError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): InventoryError => {
  if (isInventoryError(error)) return error;
  if (isDatabaseConcurrencyConflict(error)) return new InventoryError("CONCURRENCY_CONFLICT");
  return new InventoryError("PERSISTENCE_FAILED");
};

const withInventoryWriteTransaction = <
  TSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<TResult>,
): Promise<TResult> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new InventoryError(code),
      mapError,
      serialization: "queue",
    },
    work,
  );

const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new InventoryError(code));
};

const onHandSum = sql<number>`coalesce(sum(case
  when ${inventoryStockMovement.kind} = 'receipt' then ${inventoryStockMovement.quantity}
  when ${inventoryStockMovement.kind} = 'adjustment' and ${inventoryStockMovement.direction} = 'increase' then ${inventoryStockMovement.quantity}
  when ${inventoryStockMovement.kind} = 'adjustment' and ${inventoryStockMovement.direction} = 'decrease' then 0 - ${inventoryStockMovement.quantity}
  else 0
end), 0)`;

const reservedSum = sql<number>`coalesce(sum(case
  when ${inventoryStockMovement.kind} = 'reservation' then ${inventoryStockMovement.quantity}
  when ${inventoryStockMovement.kind} = 'reservation_release' then 0 - ${inventoryStockMovement.quantity}
  else 0
end), 0)`;

const stockRowSelection = {
  presentationId: catalogPresentation.id,
  packagingType: catalogPresentation.packagingType,
  unitsPerPresentation: catalogPresentation.unitsPerPresentation,
  soldOnlyComplete: catalogPresentation.soldOnlyComplete,
  presentationArchivedAt: catalogPresentation.archivedAt,
  productId: catalogProduct.id,
  productName: catalogProduct.name,
  productArchivedAt: catalogProduct.archivedAt,
  variantId: catalogVariant.id,
  variantArchivedAt: catalogVariant.archivedAt,
};

const movementHistorySelection = {
  id: inventoryStockMovement.id,
  presentationId: inventoryStockMovement.presentationId,
  kind: inventoryStockMovement.kind,
  direction: inventoryStockMovement.direction,
  quantity: inventoryStockMovement.quantity,
  reason: inventoryStockMovement.reason,
  openingId: inventoryPackageOpening.id,
  createdAt: inventoryStockMovement.createdAt,
};

const movementWithActorSelection = {
  id: inventoryStockMovement.id,
  presentationId: inventoryStockMovement.presentationId,
  kind: inventoryStockMovement.kind,
  direction: inventoryStockMovement.direction,
  quantity: inventoryStockMovement.quantity,
  reason: inventoryStockMovement.reason,
  actorId: inventoryStockMovement.actorId,
  createdAt: inventoryStockMovement.createdAt,
};

type StockRow = {
  presentationId: string;
  packagingType: string;
  unitsPerPresentation: number;
  soldOnlyComplete: boolean;
  presentationArchivedAt: Date | null;
  productId: string;
  productName: string;
  productArchivedAt: Date | null;
  variantId: string;
  variantArchivedAt: Date | null;
};

const readStockMetadata = (
  row: StockRow,
): Omit<InventoryStockView, "onHand" | "reserved" | "available" | "variantAttributes"> => ({
  presentationId: row.presentationId,
  productId: row.productId,
  productName: row.productName,
  variantId: row.variantId,
  packagingType: row.packagingType as InventoryStockView["packagingType"],
  unitsPerPresentation: row.unitsPerPresentation,
  soldOnlyComplete: row.soldOnlyComplete,
  archivedAt: row.presentationArchivedAt === null ? null : row.presentationArchivedAt.getTime(),
  variantArchivedAt: row.variantArchivedAt === null ? null : row.variantArchivedAt.getTime(),
  productArchivedAt: row.productArchivedAt === null ? null : row.productArchivedAt.getTime(),
});

const ensurePresentationExists = async <TSchema extends Record<string, unknown>>(
  executor: ReadExecutor<TSchema>,
  presentationId: string,
): Promise<void> => {
  const rows = await executor
    .select({ id: catalogPresentation.id })
    .from(catalogPresentation)
    .where(eq(catalogPresentation.id, presentationId));
  if (rows.length === 0) throw new InventoryError("PRESENTATION_NOT_FOUND");
};

const ensurePresentationMovable = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  presentationId: string,
): Promise<void> => {
  const [row] = await transaction
    .select({
      id: catalogPresentation.id,
      presentationArchivedAt: catalogPresentation.archivedAt,
      variantArchivedAt: catalogVariant.archivedAt,
      productArchivedAt: catalogProduct.archivedAt,
    })
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
    .where(eq(catalogPresentation.id, presentationId));
  if (!row) throw new InventoryError("PRESENTATION_NOT_FOUND");
  if (
    row.presentationArchivedAt !== null ||
    row.variantArchivedAt !== null ||
    row.productArchivedAt !== null
  ) {
    throw new InventoryError("PRESENTATION_ARCHIVED");
  }
};

const readTotals = async <TSchema extends Record<string, unknown>>(
  executor: ReadExecutor<TSchema>,
  presentationId: string,
): Promise<{ onHand: number; reserved: number }> => {
  const [row] = await executor
    .select({ onHand: onHandSum, reserved: reservedSum })
    .from(inventoryStockMovement)
    .where(eq(inventoryStockMovement.presentationId, presentationId));
  return {
    onHand: Number(row?.onHand ?? 0),
    reserved: Number(row?.reserved ?? 0),
  };
};

const movementMatchesOpening = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  movementId: string,
): Promise<boolean> => {
  const rows = await transaction
    .select({ id: inventoryPackageOpening.id })
    .from(inventoryPackageOpening)
    .where(
      or(
        eq(inventoryPackageOpening.sourceMovementId, movementId),
        eq(inventoryPackageOpening.targetMovementId, movementId),
      ),
    )
    .limit(1);
  return rows.length > 0;
};

interface StoredPackageOpening {
  id: string;
  sourcePresentationId: string;
  targetPresentationId: string;
  packagesOpened: number;
  unitsAdded: number;
  actorId: string | null;
  createdAt: number;
}

const readOpeningBySourceMovement = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  sourceMovementId: string,
): Promise<StoredPackageOpening | null> => {
  const [opening] = await transaction
    .select({
      id: inventoryPackageOpening.id,
      sourceMovementId: inventoryPackageOpening.sourceMovementId,
      targetMovementId: inventoryPackageOpening.targetMovementId,
      createdAt: inventoryPackageOpening.createdAt,
    })
    .from(inventoryPackageOpening)
    .where(eq(inventoryPackageOpening.sourceMovementId, sourceMovementId));
  if (opening === undefined) return null;
  const movementRows = await transaction
    .select({
      id: inventoryStockMovement.id,
      presentationId: inventoryStockMovement.presentationId,
      quantity: inventoryStockMovement.quantity,
      actorId: inventoryStockMovement.actorId,
    })
    .from(inventoryStockMovement)
    .where(
      inArray(inventoryStockMovement.id, [opening.sourceMovementId, opening.targetMovementId]),
    );
  const source = movementRows.find((row) => row.id === opening.sourceMovementId);
  const target = movementRows.find((row) => row.id === opening.targetMovementId);
  if (source === undefined || target === undefined) {
    throw new InventoryError("PERSISTENCE_FAILED");
  }
  return {
    id: opening.id,
    sourcePresentationId: source.presentationId,
    targetPresentationId: target.presentationId,
    packagesOpened: source.quantity,
    unitsAdded: target.quantity,
    actorId: source.actorId,
    createdAt: opening.createdAt.getTime(),
  };
};

const matchesOpeningPayload = (
  opening: StoredPackageOpening,
  input: OpenPackageInput,
): boolean =>
  opening.sourcePresentationId === input.sourcePresentationId &&
  opening.targetPresentationId === input.targetPresentationId &&
  opening.packagesOpened === input.quantity &&
  opening.actorId === (input.actorId ?? null);

const openingView = (opening: StoredPackageOpening): PackageOpeningView => ({
  id: opening.id,
  sourcePresentationId: opening.sourcePresentationId,
  targetPresentationId: opening.targetPresentationId,
  packagesOpened: opening.packagesOpened,
  unitsAdded: opening.unitsAdded,
  createdAt: opening.createdAt,
});

interface OpeningPresentationRow {
  id: string;
  variantId: string;
  packagingType: string;
  unitsPerPresentation: number;
  soldOnlyComplete: boolean;
  presentationArchivedAt: Date | null;
  variantArchivedAt: Date | null;
  productArchivedAt: Date | null;
}

const readOpeningPresentation = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  presentationId: string,
): Promise<OpeningPresentationRow> => {
  const [row] = await transaction
    .select({
      id: catalogPresentation.id,
      variantId: catalogPresentation.variantId,
      packagingType: catalogPresentation.packagingType,
      unitsPerPresentation: catalogPresentation.unitsPerPresentation,
      soldOnlyComplete: catalogPresentation.soldOnlyComplete,
      presentationArchivedAt: catalogPresentation.archivedAt,
      variantArchivedAt: catalogVariant.archivedAt,
      productArchivedAt: catalogProduct.archivedAt,
    })
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
    .where(eq(catalogPresentation.id, presentationId));
  if (row === undefined) throw new InventoryError("PRESENTATION_NOT_FOUND");
  return row;
};

const isEffectivelyArchived = (row: OpeningPresentationRow): boolean =>
  row.presentationArchivedAt !== null ||
  row.variantArchivedAt !== null ||
  row.productArchivedAt !== null;

const readMovementByIdempotencyKey = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  idempotencyKey: string,
): Promise<StockMovementView | null> => {
  const [row] = await transaction
    .select(movementWithActorSelection)
    .from(inventoryMovementIdempotency)
    .innerJoin(
      inventoryStockMovement,
      eq(inventoryStockMovement.id, inventoryMovementIdempotency.movementId),
    )
    .where(eq(inventoryMovementIdempotency.idempotencyKey, idempotencyKey));
  if (row === undefined) return null;
  return {
    id: row.id,
    presentationId: row.presentationId,
    kind: row.kind as InventoryMovementKind,
    direction: row.direction === null ? null : (row.direction as AdjustmentDirection),
    quantity: row.quantity,
    reason: row.reason,
    actorId: row.actorId,
    createdAt: row.createdAt.getTime(),
  };
};

const matchesMovementPayload = (
  movement: StockMovementView,
  input: RecordStockMovementInput,
): boolean =>
  movement.presentationId === input.presentationId &&
  movement.kind === input.kind &&
  movement.direction === (input.kind === "adjustment" ? input.direction : null) &&
  movement.quantity === input.quantity &&
  movement.reason === (input.reason ?? null) &&
  movement.actorId === (input.actorId ?? null);

const movementView = (input: RecordStockMovementInput, id: string, createdAt: number): StockMovementView => ({
  id,
  presentationId: input.presentationId,
  kind: input.kind,
  direction: input.kind === "adjustment" ? input.direction : null,
  quantity: input.quantity,
  reason: input.reason ?? null,
  actorId: input.actorId ?? null,
  createdAt,
});

const assertInvariant = (
  input: RecordStockMovementInput,
  totals: { onHand: number; reserved: number },
): void => {
  if (
    input.kind === "adjustment" &&
    input.direction === "decrease" &&
    totals.onHand - input.quantity < totals.reserved
  ) {
    throw new InventoryError("ADJUSTMENT_BELOW_RESERVED");
  }
};

export interface ReserveStockParams {
  movementId: string;
  presentationId: string;
  quantity: number;
  reason?: string | null;
  actorId?: string | null;
  orderId?: string | null;
  createdAt: number;
}

export type ReleaseStockParams = ReserveStockParams;

const normalizeMovementParams = (params: ReserveStockParams) => ({
  movementId: params.movementId,
  presentationId: params.presentationId,
  quantity: params.quantity,
  reason: params.reason ?? null,
  actorId: params.actorId ?? null,
  orderId: params.orderId ?? null,
  createdAt: params.createdAt,
});

const readReserved = async <TSchema extends Record<string, unknown>>(
  executor: ReadExecutor<TSchema>,
  presentationId: string,
  orderId: string | null,
): Promise<number> => {
  const conditions = [
    eq(inventoryStockMovement.presentationId, presentationId),
    orderId === null
      ? isNull(inventoryStockMovement.orderId)
      : eq(inventoryStockMovement.orderId, orderId),
  ];
  const [row] = await executor
    .select({ reserved: reservedSum })
    .from(inventoryStockMovement)
    .where(and(...conditions));
  return Number(row?.reserved ?? 0);
};

export const reserveStockInTransaction = async <
  TSchema extends Record<string, unknown>,
>(
  transaction: DatabaseTransaction<TSchema>,
  params: ReserveStockParams,
): Promise<StockMovementView> => {
  const data = normalizeMovementParams(params);
  await ensurePresentationMovable(transaction, data.presentationId);
  const totals = await readTotals(transaction, data.presentationId);
  if (data.quantity > totals.onHand - totals.reserved) {
    throw new InventoryError("INSUFFICIENT_AVAILABLE");
  }
  await transaction.insert(inventoryStockMovement).values({
    id: data.movementId,
    presentationId: data.presentationId,
    kind: "reservation",
    direction: null,
    quantity: data.quantity,
    reason: data.reason,
    actorId: data.actorId,
    orderId: data.orderId,
    createdAt: new Date(data.createdAt),
  });
  return {
    id: data.movementId,
    presentationId: data.presentationId,
    kind: "reservation",
    direction: null,
    quantity: data.quantity,
    reason: data.reason,
    actorId: data.actorId,
    createdAt: data.createdAt,
  };
};

export const releaseStockInTransaction = async <
  TSchema extends Record<string, unknown>,
>(
  transaction: DatabaseTransaction<TSchema>,
  params: ReleaseStockParams,
): Promise<StockMovementView> => {
  const data = normalizeMovementParams(params);
  if (data.orderId === null) {
    await ensurePresentationMovable(transaction, data.presentationId);
    const manualReserved = await readReserved(transaction, data.presentationId, null);
    if (data.quantity > manualReserved) {
      throw new InventoryError("RELEASE_EXCEEDS_RESERVED");
    }
  } else {
    const orderReserved = await readReserved(
      transaction,
      data.presentationId,
      data.orderId,
    );
    if (data.quantity > orderReserved) {
      throw new InventoryError("RELEASE_EXCEEDS_RESERVED");
    }
  }
  await transaction.insert(inventoryStockMovement).values({
    id: data.movementId,
    presentationId: data.presentationId,
    kind: "reservation_release",
    direction: null,
    quantity: data.quantity,
    reason: data.reason,
    actorId: data.actorId,
    orderId: data.orderId,
    createdAt: new Date(data.createdAt),
  });
  return {
    id: data.movementId,
    presentationId: data.presentationId,
    kind: "reservation_release",
    direction: null,
    quantity: data.quantity,
    reason: data.reason,
    actorId: data.actorId,
    createdAt: data.createdAt,
  };
};

export const recordStockMovement = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: RecordStockMovementInput,
): Promise<StockMovementView> => {
  const data = parseInput(RecordStockMovementSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withInventoryWriteTransaction(db, async (transaction) => {
    const existing = await readMovementByIdempotencyKey(transaction, data.idempotencyKey);
    if (existing !== null) {
      if (await movementMatchesOpening(transaction, existing.id)) {
        throw new InventoryError("IDEMPOTENCY_KEY_CONFLICT");
      }
      if (!matchesMovementPayload(existing, data)) {
        throw new InventoryError("IDEMPOTENCY_KEY_CONFLICT");
      }
      return existing;
    }
    if (data.kind === "reservation" || data.kind === "reservation_release") {
      const params: ReserveStockParams = {
        movementId: id,
        presentationId: data.presentationId,
        quantity: data.quantity,
        reason: data.reason ?? null,
        actorId: data.actorId ?? null,
        orderId: null,
        createdAt: now,
      };
      const view =
        data.kind === "reservation"
          ? await reserveStockInTransaction(transaction, params)
          : await releaseStockInTransaction(transaction, params);
      await transaction.insert(inventoryMovementIdempotency).values({
        idempotencyKey: data.idempotencyKey,
        movementId: view.id,
      });
      return view;
    }
    await ensurePresentationMovable(transaction, data.presentationId);
    const totals = await readTotals(transaction, data.presentationId);
    assertInvariant(data, totals);
    const view = movementView(data, id, now);
    await transaction.insert(inventoryStockMovement).values({
      id: view.id,
      presentationId: view.presentationId,
      kind: view.kind,
      direction: view.direction,
      quantity: view.quantity,
      reason: view.reason,
      actorId: view.actorId,
      orderId: null,
      createdAt: new Date(view.createdAt),
    });
    await transaction.insert(inventoryMovementIdempotency).values({
      idempotencyKey: data.idempotencyKey,
      movementId: view.id,
    });
    return view;
  });
};

export const openInventoryPackage = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: OpenPackageInput,
): Promise<PackageOpeningView> => {
  const data = parseInput(OpenPackageSchema, input);
  const now = data.now ?? Date.now();
  const openingId = randomUUID();
  const sourceMovementId = randomUUID();
  const targetMovementId = randomUUID();
  return withInventoryWriteTransaction(db, async (transaction) => {
    const [existingKey] = await transaction
      .select({ movementId: inventoryMovementIdempotency.movementId })
      .from(inventoryMovementIdempotency)
      .where(eq(inventoryMovementIdempotency.idempotencyKey, data.idempotencyKey));
    if (existingKey !== undefined) {
      const opening = await readOpeningBySourceMovement(transaction, existingKey.movementId);
      if (opening === null) throw new InventoryError("IDEMPOTENCY_KEY_CONFLICT");
      if (!matchesOpeningPayload(opening, data)) {
        throw new InventoryError("IDEMPOTENCY_KEY_CONFLICT");
      }
      return openingView(opening);
    }
    if (data.sourcePresentationId === data.targetPresentationId) {
      throw new InventoryError("OPENING_SAME_PRESENTATION");
    }
    const source = await readOpeningPresentation(transaction, data.sourcePresentationId);
    const target = await readOpeningPresentation(transaction, data.targetPresentationId);
    if (isEffectivelyArchived(source) || isEffectivelyArchived(target)) {
      throw new InventoryError("PRESENTATION_ARCHIVED");
    }
    if (source.packagingType !== "closed_packaging" || source.soldOnlyComplete) {
      throw new InventoryError("OPENING_SOURCE_NOT_OPENABLE");
    }
    if (target.variantId !== source.variantId) {
      throw new InventoryError("OPENING_VARIANT_MISMATCH");
    }
    if (target.packagingType !== "loose_units" || target.unitsPerPresentation !== 1) {
      throw new InventoryError("OPENING_TARGET_INVALID");
    }
    const sourceTotals = await readTotals(transaction, data.sourcePresentationId);
    if (data.quantity > sourceTotals.onHand - sourceTotals.reserved) {
      throw new InventoryError("OPENING_INSUFFICIENT_AVAILABLE");
    }
    const unitsAdded = data.quantity * source.unitsPerPresentation;
    const targetTotals = await readTotals(transaction, data.targetPresentationId);
    if (
      !Number.isSafeInteger(unitsAdded) ||
      !Number.isSafeInteger(targetTotals.onHand + unitsAdded)
    ) {
      throw new InventoryError("OPENING_QUANTITY_OVERFLOW");
    }
    const createdAt = new Date(now);
    await transaction.insert(inventoryStockMovement).values({
      id: sourceMovementId,
      presentationId: data.sourcePresentationId,
      kind: "adjustment",
      direction: "decrease",
      quantity: data.quantity,
      reason: PACKAGE_OPENING_REASON,
      actorId: data.actorId ?? null,
      orderId: null,
      createdAt,
    });
    await transaction.insert(inventoryStockMovement).values({
      id: targetMovementId,
      presentationId: data.targetPresentationId,
      kind: "adjustment",
      direction: "increase",
      quantity: unitsAdded,
      reason: PACKAGE_OPENING_REASON,
      actorId: data.actorId ?? null,
      orderId: null,
      createdAt,
    });
    await transaction.insert(inventoryPackageOpening).values({
      id: openingId,
      sourceMovementId,
      targetMovementId,
      createdAt,
    });
    await transaction.insert(inventoryMovementIdempotency).values({
      idempotencyKey: data.idempotencyKey,
      movementId: sourceMovementId,
    });
    return {
      id: openingId,
      sourcePresentationId: data.sourcePresentationId,
      targetPresentationId: data.targetPresentationId,
      packagesOpened: data.quantity,
      unitsAdded,
      createdAt: now,
    };
  });
};

const buildStockPageSelection = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  conditions: SQL[],
  limit: number,
) => {
  const query = db
    .select({ id: catalogPresentation.id })
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId));
  if (conditions.length > 0) query.where(and(...conditions));
  query.orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id)).limit(limit);
  return query;
};

const readStockPage = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  conditions: SQL[],
  limit: number,
): Promise<InventoryStockView[]> => {
  const metadataQuery = db
    .select(stockRowSelection)
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
    .where(inArray(catalogPresentation.id, buildStockPageSelection(db, conditions, limit)))
    .orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id));
  const totalsQuery = db
    .select({
      presentationId: inventoryStockMovement.presentationId,
      onHand: onHandSum,
      reserved: reservedSum,
    })
    .from(inventoryStockMovement)
    .where(
      inArray(
        inventoryStockMovement.presentationId,
        buildStockPageSelection(db, conditions, limit),
      ),
    )
    .groupBy(inventoryStockMovement.presentationId);
  const attributeQuery = db
    .select({
      variantId: catalogVariantAttributeValue.variantId,
      name: catalogVariantAttribute.name,
      value: catalogVariantAttributeValue.value,
    })
    .from(catalogVariantAttributeValue)
    .innerJoin(
      catalogVariantAttribute,
      eq(catalogVariantAttribute.id, catalogVariantAttributeValue.attributeId),
    )
    .where(
      inArray(
        catalogVariantAttributeValue.variantId,
        db
          .select({ id: catalogVariant.id })
          .from(catalogPresentation)
          .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
          .where(inArray(catalogPresentation.id, buildStockPageSelection(db, conditions, limit))),
      ),
    )
    .orderBy(
      asc(catalogVariantAttributeValue.variantId),
      asc(catalogVariantAttribute.position),
      asc(catalogVariantAttribute.id),
    );
  const [metadataRows, totalRows, attributeRows] = await db.batch([
    metadataQuery,
    totalsQuery,
    attributeQuery,
  ]);
  const totalsByPresentation = new Map<string, { onHand: number; reserved: number }>();
  for (const row of totalRows) {
    totalsByPresentation.set(row.presentationId, {
      onHand: Number(row.onHand ?? 0),
      reserved: Number(row.reserved ?? 0),
    });
  }
  const attributesByVariant = new Map<string, Array<{ name: string; value: string }>>();
  for (const row of attributeRows) {
    const attributes = attributesByVariant.get(row.variantId) ?? [];
    attributes.push({ name: row.name, value: row.value });
    attributesByVariant.set(row.variantId, attributes);
  }
  return metadataRows.map((row) => {
    const metadata = readStockMetadata(row);
    const totals = totalsByPresentation.get(metadata.presentationId) ?? {
      onHand: 0,
      reserved: 0,
    };
    return {
      ...metadata,
      variantAttributes: attributesByVariant.get(metadata.variantId) ?? [],
      onHand: totals.onHand,
      reserved: totals.reserved,
      available: totals.onHand - totals.reserved,
    };
  });
};

export const getInventoryStock = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  presentationId: string,
): Promise<InventoryStockView> => {
  ensureReadable(db);
  const id = parseInput(OpaqueIdSchema, presentationId);
  try {
    const metadataQuery = db
      .select(stockRowSelection)
      .from(catalogPresentation)
      .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
      .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
      .where(eq(catalogPresentation.id, id));
    const totalsQuery = db
      .select({ onHand: onHandSum, reserved: reservedSum })
      .from(inventoryStockMovement)
      .where(eq(inventoryStockMovement.presentationId, id));
    const attributeQuery = db
      .select({
        name: catalogVariantAttribute.name,
        value: catalogVariantAttributeValue.value,
      })
      .from(catalogVariantAttributeValue)
      .innerJoin(
        catalogVariantAttribute,
        eq(catalogVariantAttribute.id, catalogVariantAttributeValue.attributeId),
      )
      .innerJoin(
        catalogVariant,
        eq(catalogVariant.id, catalogVariantAttributeValue.variantId),
      )
      .innerJoin(
        catalogPresentation,
        eq(catalogPresentation.variantId, catalogVariant.id),
      )
      .where(eq(catalogPresentation.id, id))
      .orderBy(asc(catalogVariantAttribute.position), asc(catalogVariantAttribute.id));
    const [metadataRows, totalsRows, attributeRows] = await db.batch([
      metadataQuery,
      totalsQuery,
      attributeQuery,
    ]);
    const row = metadataRows[0];
    if (row === undefined) throw new InventoryError("PRESENTATION_NOT_FOUND");
    const metadata = readStockMetadata(row);
    const totalsRow = totalsRows[0];
    const onHand = Number(totalsRow?.onHand ?? 0);
    const reserved = Number(totalsRow?.reserved ?? 0);
    return {
      ...metadata,
      variantAttributes: attributeRows,
      onHand,
      reserved,
      available: onHand - reserved,
    };
  } catch (error) {
    throw mapError(error);
  }
};

export const listInventoryStock = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListInventoryInput,
): Promise<InventoryStockView[]> => {
  ensureReadable(db);
  const data = parseInput(ListInventorySchema, input);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const includeArchived = data?.includeArchived ?? false;
  const limit = data?.limit ?? INVENTORY_LIST_DEFAULT_LIMIT;
  const after = data?.after;
  try {
    let anchor: { createdAt: number; id: string } | null = null;
    if (after !== undefined) {
      const [anchorRow] = await db
        .select({ id: catalogPresentation.id, createdAt: catalogPresentation.createdAt })
        .from(catalogPresentation)
        .where(eq(catalogPresentation.id, after));
      if (anchorRow === undefined) throw new InventoryError("INVALID_INPUT");
      anchor = { createdAt: anchorRow.createdAt.getTime(), id: anchorRow.id };
    }
    const conditions: SQL[] = [];
    if (!includeArchived) {
      conditions.push(
        isNull(catalogPresentation.archivedAt),
        isNull(catalogVariant.archivedAt),
        isNull(catalogProduct.archivedAt),
      );
    }
    if (anchor !== null) {
      const anchorDate = new Date(anchor.createdAt);
      const anchorCondition = or(
        gt(catalogPresentation.createdAt, anchorDate),
        and(
          eq(catalogPresentation.createdAt, anchorDate),
          gt(catalogPresentation.id, anchor.id),
        ),
      );
      if (anchorCondition !== undefined) conditions.push(anchorCondition);
    }
    if (query === undefined) {
      return await readStockPage(db, conditions, limit);
    }
    const searchWords = parseSearchWords(query);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidatesQuery = db
        .select({
          id: catalogPresentation.id,
          productName: catalogProduct.name,
          variantId: catalogVariant.id,
        })
        .from(catalogPresentation)
        .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
        .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId));
      if (conditions.length > 0) candidatesQuery.where(and(...conditions));
      candidatesQuery.orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id));
      const candidateVariantsQuery = db
        .select({ id: catalogVariant.id })
        .from(catalogPresentation)
        .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
        .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId));
      if (conditions.length > 0) candidateVariantsQuery.where(and(...conditions));
      const candidateValuesQuery = db
        .select({
          variantId: catalogVariantAttributeValue.variantId,
          value: catalogVariantAttributeValue.value,
        })
        .from(catalogVariantAttributeValue)
        .where(
          inArray(
            catalogVariantAttributeValue.variantId,
            candidateVariantsQuery,
          ),
        );
      const [candidates, candidateValues] = await db.batch([
        candidatesQuery,
        candidateValuesQuery,
      ]);
      const valuesByVariant = new Map<string, string[]>();
      for (const row of candidateValues) {
        const values = valuesByVariant.get(row.variantId) ?? [];
        values.push(row.value);
        valuesByVariant.set(row.variantId, values);
      }
      const matchingIds = candidates
        .filter((row) =>
          matchesSearchWords(
            row.productName,
            { attributeValues: valuesByVariant.get(row.variantId) ?? [] },
            searchWords,
          ),
        )
        .map((row) => row.id);
      const pageIds = matchingIds.slice(0, limit);
      if (pageIds.length === 0) return [];
      const pageConditions: SQL[] = [
        sql`${catalogPresentation.id} in (select value from json_each(${JSON.stringify(pageIds)}))`,
      ];
      if (!includeArchived) {
        pageConditions.push(
          isNull(catalogPresentation.archivedAt),
          isNull(catalogVariant.archivedAt),
          isNull(catalogProduct.archivedAt),
        );
      }
      const page = await readStockPage(db, pageConditions, limit);
      const stable =
        page.length === pageIds.length &&
        page.every(
          (row, index) =>
            row.presentationId === pageIds[index] &&
            matchesSearchWords(
              row.productName,
              {
                attributeValues: row.variantAttributes.map((attribute) => attribute.value),
              },
              searchWords,
            ),
        );
      if (stable) return page;
      if (attempt < 2) continue;
      throw new InventoryError("CONCURRENCY_CONFLICT");
    }
    return [];
  } catch (error) {
    throw mapError(error);
  }
};

export const listInventoryMovements = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  presentationId: string,
  input?: ListInventoryMovementsInput,
): Promise<InventoryMovementHistoryView[]> => {
  ensureReadable(db);
  const id = parseInput(OpaqueIdSchema, presentationId);
  const data = parseInput(ListInventoryMovementsSchema, input);
  const limit = data?.limit ?? INVENTORY_LIST_DEFAULT_LIMIT;
  const after = data?.after;
  try {
    const presentationQuery = db
      .select({ id: catalogPresentation.id })
      .from(catalogPresentation)
      .where(eq(catalogPresentation.id, id));
    if (after === undefined) {
      const historyQuery = db
        .select(movementHistorySelection)
        .from(inventoryStockMovement)
        .leftJoin(
          inventoryPackageOpening,
          or(
            eq(inventoryPackageOpening.sourceMovementId, inventoryStockMovement.id),
            eq(inventoryPackageOpening.targetMovementId, inventoryStockMovement.id),
          ),
        )
        .where(eq(inventoryStockMovement.presentationId, id))
        .orderBy(desc(inventoryStockMovement.createdAt), desc(inventoryStockMovement.id))
        .limit(limit);
      const [presentationRows, historyRows] = await db.batch([presentationQuery, historyQuery]);
      if (presentationRows.length === 0) {
        throw new InventoryError("PRESENTATION_NOT_FOUND");
      }
      return historyRows.map((row) => ({
        id: row.id,
        presentationId: row.presentationId,
        kind: row.kind as InventoryMovementKind,
        direction: row.direction === null ? null : (row.direction as AdjustmentDirection),
        quantity: row.quantity,
        reason: row.reason,
        openingId: row.openingId ?? null,
        createdAt: row.createdAt.getTime(),
      }));
    }
    const anchorCondition = and(
      eq(inventoryStockMovement.id, after),
      eq(inventoryStockMovement.presentationId, id),
    );
    const anchorQuery = db
      .select({ id: inventoryStockMovement.id })
      .from(inventoryStockMovement)
      .where(anchorCondition);
    const anchorCreatedAtQuery = db
      .select({ value: inventoryStockMovement.createdAt })
      .from(inventoryStockMovement)
      .where(anchorCondition)
      .limit(1);
    const anchorIdQuery = db
      .select({ value: inventoryStockMovement.id })
      .from(inventoryStockMovement)
      .where(anchorCondition)
      .limit(1);
    const cursorCondition = or(
      lt(inventoryStockMovement.createdAt, anchorCreatedAtQuery),
      and(
        eq(inventoryStockMovement.createdAt, anchorCreatedAtQuery),
        lt(inventoryStockMovement.id, anchorIdQuery),
      ),
    );
    const historyConditions: SQL[] = [eq(inventoryStockMovement.presentationId, id)];
    if (cursorCondition !== undefined) historyConditions.push(cursorCondition);
    const historyQuery = db
      .select(movementHistorySelection)
      .from(inventoryStockMovement)
      .leftJoin(
        inventoryPackageOpening,
        or(
          eq(inventoryPackageOpening.sourceMovementId, inventoryStockMovement.id),
          eq(inventoryPackageOpening.targetMovementId, inventoryStockMovement.id),
        ),
      )
      .where(and(...historyConditions))
      .orderBy(desc(inventoryStockMovement.createdAt), desc(inventoryStockMovement.id))
      .limit(limit);
    const [presentationRows, anchorRows, historyRows] = await db.batch([
      presentationQuery,
      anchorQuery,
      historyQuery,
    ]);
    if (presentationRows.length === 0) {
      throw new InventoryError("PRESENTATION_NOT_FOUND");
    }
    if (anchorRows.length === 0) throw new InventoryError("INVALID_INPUT");
    return historyRows.map((row) => ({
      id: row.id,
      presentationId: row.presentationId,
      kind: row.kind as InventoryMovementKind,
      direction: row.direction === null ? null : (row.direction as AdjustmentDirection),
      quantity: row.quantity,
      reason: row.reason,
      openingId: row.openingId ?? null,
      createdAt: row.createdAt.getTime(),
    }));
  } catch (error) {
    throw mapError(error);
  }
};

export const getPresentationStock = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  presentationId: string,
): Promise<PresentationStockView> => {
  ensureReadable(db);
  const id = parseInput(OpaqueIdSchema, presentationId);
  try {
    await ensurePresentationExists(db, id);
    const totals = await readTotals(db, id);
    return {
      presentationId: id,
      onHand: totals.onHand,
      reserved: totals.reserved,
      available: totals.onHand - totals.reserved,
    };
  } catch (error) {
    throw mapError(error);
  }
};
