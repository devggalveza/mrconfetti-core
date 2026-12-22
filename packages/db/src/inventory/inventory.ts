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

export interface InventoryStockView extends PresentationStockView {
  productId: string;
  productName: string;
  variantId: string;
  size: string | null;
  color: string | null;
  design: string | null;
  material: string | null;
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

const onHandSumSql = (prefix = ""): string => `COALESCE(SUM(CASE
  WHEN ${prefix}kind = 'receipt' THEN ${prefix}quantity
  WHEN ${prefix}kind = 'adjustment' AND ${prefix}direction = 'increase' THEN ${prefix}quantity
  WHEN ${prefix}kind = 'adjustment' AND ${prefix}direction = 'decrease' THEN -${prefix}quantity
  ELSE 0
END), 0)`;

const reservedSumSql = (prefix = ""): string => `COALESCE(SUM(CASE
  WHEN ${prefix}kind = 'reservation' THEN ${prefix}quantity
  WHEN ${prefix}kind = 'reservation_release' THEN -${prefix}quantity
  ELSE 0
END), 0)`;

const nullableNumber = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

const STOCK_ROW_COLUMNS = `p.id AS presentation_id,
  p.packaging_type, p.units_per_presentation, p.sold_only_complete,
  p.archived_at AS presentation_archived_at,
  product.id AS product_id, product.name AS product_name,
  product.archived_at AS product_archived_at,
  v.id AS variant_id, v.size, v.color, v.design, v.material,
  v.archived_at AS variant_archived_at`;

const STOCK_ROW_FROM = `FROM catalog_presentation AS p
  JOIN catalog_variant AS v ON v.id = p.variant_id
  JOIN catalog_product AS product ON product.id = v.product_id`;

const readStockMetadata = (
  row: Row,
): Omit<InventoryStockView, "onHand" | "reserved" | "available"> => ({
  presentationId: String(row.presentation_id),
  productId: String(row.product_id),
  productName: String(row.product_name),
  variantId: String(row.variant_id),
  size: row.size === null ? null : String(row.size),
  color: row.color === null ? null : String(row.color),
  design: row.design === null ? null : String(row.design),
  material: row.material === null ? null : String(row.material),
  packagingType: String(row.packaging_type) as InventoryStockView["packagingType"],
  unitsPerPresentation: Number(row.units_per_presentation),
  soldOnlyComplete: Number(row.sold_only_complete) === 1,
  archivedAt: nullableNumber(row.presentation_archived_at),
  variantArchivedAt: nullableNumber(row.variant_archived_at),
  productArchivedAt: nullableNumber(row.product_archived_at),
});

const readTotals = async (
  executor: Client | Transaction,
  presentationId: string,
): Promise<{ onHand: number; reserved: number }> => {
  const result = await executor.execute({
    sql: `SELECT
      ${onHandSumSql()} AS on_hand,
      ${reservedSumSql()} AS reserved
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

const readStockPage = async (
  client: InventoryClient,
  whereClause: string,
  args: Array<string | number>,
  limit: number,
): Promise<InventoryStockView[]> => {
  const pageSql = `SELECT p.id ${STOCK_ROW_FROM}${whereClause} ORDER BY p.created_at, p.id LIMIT ?`;
  const pageArgs = [...args, limit];
  const metadataSql = `SELECT ${STOCK_ROW_COLUMNS} ${STOCK_ROW_FROM} WHERE p.id IN (${pageSql}) ORDER BY p.created_at, p.id`;
  const totalsSql = `SELECT movement.presentation_id,
    ${onHandSumSql("movement.")} AS on_hand,
    ${reservedSumSql("movement.")} AS reserved
    FROM inventory_stock_movement AS movement
    WHERE movement.presentation_id IN (${pageSql})
    GROUP BY movement.presentation_id`;
  const resultSets = await client.batch(
    [
      { sql: metadataSql, args: pageArgs },
      { sql: totalsSql, args: pageArgs },
    ],
    "read",
  );
  const totalsByPresentation = new Map<string, { onHand: number; reserved: number }>();
  for (const row of resultSets[1]?.rows ?? []) {
    totalsByPresentation.set(String(row.presentation_id), {
      onHand: Number(row.on_hand ?? 0),
      reserved: Number(row.reserved ?? 0),
    });
  }
  return (resultSets[0]?.rows ?? []).map((row) => {
    const metadata = readStockMetadata(row);
    const totals = totalsByPresentation.get(metadata.presentationId) ?? {
      onHand: 0,
      reserved: 0,
    };
    return {
      ...metadata,
      onHand: totals.onHand,
      reserved: totals.reserved,
      available: totals.onHand - totals.reserved,
    };
  });
};

export const getInventoryStock = async (
  client: InventoryClient,
  presentationId: string,
): Promise<InventoryStockView> => {
  if (client.protocol !== "file") throw new InventoryError("INVALID_DATABASE_PATH");
  const id = parseInput(OpaqueIdSchema, presentationId);
  try {
    const resultSets = await client.batch(
      [
        { sql: `SELECT ${STOCK_ROW_COLUMNS} ${STOCK_ROW_FROM} WHERE p.id = ?`, args: [id] },
        {
          sql: `SELECT ${onHandSumSql()} AS on_hand, ${reservedSumSql()} AS reserved
            FROM inventory_stock_movement WHERE presentation_id = ?`,
          args: [id],
        },
      ],
      "read",
    );
    const row = resultSets[0]?.rows[0];
    if (row === undefined) throw new InventoryError("PRESENTATION_NOT_FOUND");
    const metadata = readStockMetadata(row);
    const totalsRow = resultSets[1]?.rows[0];
    const onHand = Number(totalsRow?.on_hand ?? 0);
    const reserved = Number(totalsRow?.reserved ?? 0);
    return {
      ...metadata,
      onHand,
      reserved,
      available: onHand - reserved,
    };
  } catch (error) {
    throw mapError(error);
  }
};

export const listInventoryStock = async (
  client: InventoryClient,
  input?: ListInventoryInput,
): Promise<InventoryStockView[]> => {
  if (client.protocol !== "file") throw new InventoryError("INVALID_DATABASE_PATH");
  const data = parseInput(ListInventorySchema, input);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const includeArchived = data?.includeArchived ?? false;
  const limit = data?.limit ?? INVENTORY_LIST_DEFAULT_LIMIT;
  const after = data?.after;
  try {
    let anchor: { createdAt: number; id: string } | null = null;
    if (after !== undefined) {
      const anchorResult = await client.execute({
        sql: "SELECT id, created_at FROM catalog_presentation WHERE id = ?",
        args: [after],
      });
      const anchorRow = anchorResult.rows[0];
      if (anchorRow === undefined) throw new InventoryError("INVALID_INPUT");
      anchor = { createdAt: Number(anchorRow.created_at), id: String(anchorRow.id) };
    }
    const conditions: string[] = [];
    const args: Array<string | number> = [];
    if (!includeArchived) {
      conditions.push("p.archived_at IS NULL", "v.archived_at IS NULL", "product.archived_at IS NULL");
    }
    if (anchor !== null) {
      conditions.push("(p.created_at > ? OR (p.created_at = ? AND p.id > ?))");
      args.push(anchor.createdAt, anchor.createdAt, anchor.id);
    }
    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";
    const foldedQuery = query?.toLowerCase();
    if (foldedQuery === undefined) {
      return await readStockPage(client, whereClause, args, limit);
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidates = await client.execute({
        sql: `SELECT p.id, product.name ${STOCK_ROW_FROM}${whereClause} ORDER BY p.created_at, p.id`,
        args,
      });
      const matchingIds = candidates.rows
        .filter((row) => String(row.name).toLowerCase().includes(foldedQuery))
        .map((row) => String(row.id));
      const pageIds = matchingIds.slice(0, limit);
      if (pageIds.length === 0) return [];
      const pageConditions = ["p.id IN (SELECT value FROM json_each(?))"];
      const pageArgs: Array<string | number> = [JSON.stringify(pageIds)];
      if (!includeArchived) {
        pageConditions.push(
          "p.archived_at IS NULL",
          "v.archived_at IS NULL",
          "product.archived_at IS NULL",
        );
      }
      const pageWhereClause = ` WHERE ${pageConditions.join(" AND ")}`;
      const page = await readStockPage(client, pageWhereClause, pageArgs, limit);
      const stable =
        page.length === pageIds.length &&
        page.every(
          (row, index) =>
            row.presentationId === pageIds[index] &&
            row.productName.toLowerCase().includes(foldedQuery),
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

export const listInventoryMovements = async (
  client: InventoryClient,
  presentationId: string,
  input?: ListInventoryMovementsInput,
): Promise<InventoryMovementHistoryView[]> => {
  if (client.protocol !== "file") throw new InventoryError("INVALID_DATABASE_PATH");
  const id = parseInput(OpaqueIdSchema, presentationId);
  const data = parseInput(ListInventoryMovementsSchema, input);
  const limit = data?.limit ?? INVENTORY_LIST_DEFAULT_LIMIT;
  const after = data?.after;
  try {
    const statements: Array<{ sql: string; args: Array<string | number> }> = [
      { sql: "SELECT id FROM catalog_presentation WHERE id = ?", args: [id] },
    ];
    if (after !== undefined) {
      statements.push({
        sql: "SELECT id FROM inventory_stock_movement WHERE id = ? AND presentation_id = ?",
        args: [after, id],
      });
    }
    const historySql =
      after !== undefined
        ? `WITH anchor AS (
            SELECT created_at, id FROM inventory_stock_movement
            WHERE id = ? AND presentation_id = ?
          )
          SELECT id, presentation_id, kind, direction, quantity, reason, created_at
          FROM inventory_stock_movement
          WHERE presentation_id = ? AND (
            created_at < (SELECT created_at FROM anchor)
            OR (created_at = (SELECT created_at FROM anchor) AND id < (SELECT id FROM anchor))
          )
          ORDER BY created_at DESC, id DESC LIMIT ?`
        : `SELECT id, presentation_id, kind, direction, quantity, reason, created_at
          FROM inventory_stock_movement
          WHERE presentation_id = ?
          ORDER BY created_at DESC, id DESC LIMIT ?`;
    statements.push({
      sql: historySql,
      args: after !== undefined ? [after, id, id, limit] : [id, limit],
    });
    const resultSets = await client.batch(statements, "read");
    if ((resultSets[0]?.rows.length ?? 0) === 0) {
      throw new InventoryError("PRESENTATION_NOT_FOUND");
    }
    if (after !== undefined && (resultSets[1]?.rows.length ?? 0) === 0) {
      throw new InventoryError("INVALID_INPUT");
    }
    const rows = after !== undefined ? resultSets[2]?.rows ?? [] : resultSets[1]?.rows ?? [];
    return rows.map((row) => ({
      id: String(row.id),
      presentationId: String(row.presentation_id),
      kind: String(row.kind) as InventoryMovementKind,
      direction:
        row.direction === null ? null : (String(row.direction) as AdjustmentDirection),
      quantity: Number(row.quantity),
      reason: row.reason === null ? null : String(row.reason),
      createdAt: Number(row.created_at),
    }));
  } catch (error) {
    throw mapError(error);
  }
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
