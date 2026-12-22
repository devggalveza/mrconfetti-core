import { randomUUID } from "node:crypto";

import type { Client, Row, Transaction } from "@libsql/client";
import { z } from "zod";

import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";

export const INVENTORY_MOVEMENT_KINDS = [
  "receipt",
  "adjustment",
  "reservation",
  "reservation_release",
] as const;
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number];
export const ADJUSTMENT_DIRECTIONS = ["increase", "decrease"] as const;
export type AdjustmentDirection = (typeof ADJUSTMENT_DIRECTIONS)[number];
export type InventoryClient = Client;

export const INVENTORY_ERROR_CODES = [
  "INVALID_INPUT", "INVALID_DATABASE_PATH", "PRESENTATION_NOT_FOUND", "PRESENTATION_ARCHIVED",
  "INSUFFICIENT_AVAILABLE", "ADJUSTMENT_BELOW_RESERVED", "RELEASE_EXCEEDS_RESERVED",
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
  IDEMPOTENCY_KEY_CONFLICT: "Idempotency key already used with a different request",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Inventory operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Inventory persistence failed",
};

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

export type RecordStockMovementInput = z.infer<typeof RecordStockMovementSchema>;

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

const writeQueues = new WeakMap<Client, Promise<void>>();

const acquireWriteSlot = async (client: InventoryClient): Promise<() => void> => {
  const previous = writeQueues.get(client) ?? Promise.resolve();
  let release = (): void => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  writeQueues.set(client, tail);
  await previous;
  return () => {
    release();
    if (writeQueues.get(client) === tail) {
      writeQueues.delete(client);
    }
  };
};

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new InventoryError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): InventoryError => {
  if (isInventoryError(error)) return error;
  const text = error instanceof Error
    ? `${String((error as { code?: unknown }).code ?? "")} ${error.message}`.toLowerCase()
    : typeof error === "string" ? error.toLowerCase() : "";
  const concurrency = [
    "sqlite_busy",
    "sqlite_locked",
    "database is locked",
    "database table is locked",
    "transaction_closed",
  ];
  if (concurrency.some((marker) => text.includes(marker))) {
    return new InventoryError("CONCURRENCY_CONFLICT");
  }
  return new InventoryError("PERSISTENCE_FAILED");
};

const rollbackQuietly = async (transaction: Transaction): Promise<void> => {
  try {
    if (!transaction.closed) await transaction.rollback();
  } catch {
    return;
  }
};

const closeQuietly = (transaction: Transaction): void => {
  try {
    transaction.close();
  } catch {
    return;
  }
};

const withInventoryWriteTransaction = async <T>(
  client: InventoryClient,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> => {
  if (client.protocol !== "file") throw new InventoryError("INVALID_DATABASE_PATH");
  const release = await acquireWriteSlot(client);
  try {
    let transaction: Transaction;
    try {
      transaction = await client.transaction("write");
    } catch (error) {
      throw mapError(error);
    }
    try {
      const foreignKeys = await transaction.execute("PRAGMA foreign_keys");
      const flag = foreignKeys.rows[0];
      if (Number(flag?.foreign_keys ?? flag?.[0] ?? 0) !== 1) {
        throw new InventoryError("FOREIGN_KEYS_DISABLED");
      }
      const result = await work(transaction);
      await transaction.commit();
      return result;
    } catch (error) {
      await rollbackQuietly(transaction);
      throw mapError(error);
    } finally {
      closeQuietly(transaction);
    }
  } finally {
    release();
  }
};

const ensurePresentationExists = async (
  executor: Client | Transaction,
  presentationId: string,
): Promise<void> => {
  const result = await executor.execute({
    sql: "SELECT id FROM catalog_presentation WHERE id = ?",
    args: [presentationId],
  });
  if (result.rows.length === 0) throw new InventoryError("PRESENTATION_NOT_FOUND");
};

const ensurePresentationMovable = async (
  transaction: Transaction,
  presentationId: string,
): Promise<void> => {
  const result = await transaction.execute({
    sql: "SELECT p.id, p.archived_at AS presentation_archived_at, v.archived_at AS variant_archived_at, product.archived_at AS product_archived_at FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id JOIN catalog_product AS product ON product.id = v.product_id WHERE p.id = ?",
    args: [presentationId],
  });
  const row = result.rows[0];
  if (!row) throw new InventoryError("PRESENTATION_NOT_FOUND");
  if (
    row.presentation_archived_at !== null ||
    row.variant_archived_at !== null ||
    row.product_archived_at !== null
  ) {
    throw new InventoryError("PRESENTATION_ARCHIVED");
  }
};

const readTotals = async (
  executor: Client | Transaction,
  presentationId: string,
): Promise<{ onHand: number; reserved: number }> => {
  const result = await executor.execute({
    sql: `SELECT
      COALESCE(SUM(CASE
        WHEN kind = 'receipt' THEN quantity
        WHEN kind = 'adjustment' AND direction = 'increase' THEN quantity
        WHEN kind = 'adjustment' AND direction = 'decrease' THEN -quantity
        ELSE 0
      END), 0) AS on_hand,
      COALESCE(SUM(CASE
        WHEN kind = 'reservation' THEN quantity
        WHEN kind = 'reservation_release' THEN -quantity
        ELSE 0
      END), 0) AS reserved
      FROM inventory_stock_movement WHERE presentation_id = ?`,
    args: [presentationId],
  });
  const row: Row | undefined = result.rows[0];
  return {
    onHand: Number(row?.on_hand ?? 0),
    reserved: Number(row?.reserved ?? 0),
  };
};

const readMovementByIdempotencyKey = async (
  executor: Transaction,
  idempotencyKey: string,
): Promise<StockMovementView | null> => {
  const result = await executor.execute({
    sql: `SELECT movement.id, movement.presentation_id, movement.kind, movement.direction,
      movement.quantity, movement.reason, movement.actor_id, movement.created_at
      FROM inventory_movement_idempotency AS idempotency
      JOIN inventory_stock_movement AS movement ON movement.id = idempotency.movement_id
      WHERE idempotency.idempotency_key = ?`,
    args: [idempotencyKey],
  });
  const row = result.rows[0];
  if (row === undefined) return null;
  return {
    id: String(row.id),
    presentationId: String(row.presentation_id),
    kind: String(row.kind) as InventoryMovementKind,
    direction: row.direction === null ? null : (String(row.direction) as AdjustmentDirection),
    quantity: Number(row.quantity),
    reason: row.reason === null ? null : String(row.reason),
    actorId: row.actor_id === null ? null : String(row.actor_id),
    createdAt: Number(row.created_at),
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
  const available = totals.onHand - totals.reserved;
  if (input.kind === "reservation" && input.quantity > available) {
    throw new InventoryError("INSUFFICIENT_AVAILABLE");
  }
  if (input.kind === "reservation_release" && input.quantity > totals.reserved) {
    throw new InventoryError("RELEASE_EXCEEDS_RESERVED");
  }
  if (
    input.kind === "adjustment" &&
    input.direction === "decrease" &&
    totals.onHand - input.quantity < totals.reserved
  ) {
    throw new InventoryError("ADJUSTMENT_BELOW_RESERVED");
  }
};

export const recordStockMovement = async (
  client: InventoryClient,
  input: RecordStockMovementInput,
): Promise<StockMovementView> => {
  const data = parseInput(RecordStockMovementSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withInventoryWriteTransaction(client, async (transaction) => {
    const existing = await readMovementByIdempotencyKey(transaction, data.idempotencyKey);
    if (existing !== null) {
      if (!matchesMovementPayload(existing, data)) {
        throw new InventoryError("IDEMPOTENCY_KEY_CONFLICT");
      }
      return existing;
    }
    await ensurePresentationMovable(transaction, data.presentationId);
    const totals = await readTotals(transaction, data.presentationId);
    assertInvariant(data, totals);
    const view = movementView(data, id, now);
    await transaction.execute({
      sql: "INSERT INTO inventory_stock_movement (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [
        view.id,
        view.presentationId,
        view.kind,
        view.direction,
        view.quantity,
        view.reason,
        view.actorId,
        view.createdAt,
      ],
    });
    await transaction.execute({
      sql: "INSERT INTO inventory_movement_idempotency (idempotency_key, movement_id) VALUES (?, ?)",
      args: [data.idempotencyKey, view.id],
    });
    return view;
  });
};

export const getPresentationStock = async (
  client: InventoryClient,
  presentationId: string,
): Promise<PresentationStockView> => {
  if (client.protocol !== "file") throw new InventoryError("INVALID_DATABASE_PATH");
  const id = parseInput(OpaqueIdSchema, presentationId);
  try {
    await ensurePresentationExists(client, id);
    const totals = await readTotals(client, id);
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
