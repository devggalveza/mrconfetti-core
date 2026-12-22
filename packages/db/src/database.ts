import type { Client } from "@libsql/client";
import { sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";

export type Database<TFullSchema extends Record<string, unknown> = Record<string, never>> =
  LibSQLDatabase<TFullSchema> & { $client: Client };

export type DatabaseTransaction<
  TFullSchema extends Record<string, unknown> = Record<string, never>,
> = Parameters<Parameters<Database<TFullSchema>["transaction"]>[0]>[0];

export type DatabaseWriteErrorCode =
  | "INVALID_DATABASE_PATH"
  | "FOREIGN_KEYS_DISABLED"
  | "CONCURRENCY_CONFLICT";

export type DatabaseWriteOptions = {
  createError: (code: DatabaseWriteErrorCode) => Error;
  mapError: (error: unknown) => Error;
  serialization?: "reject" | "queue";
};

const CONCURRENCY_MARKERS = [
  "sqlite_busy",
  "sqlite_locked",
  "database is locked",
  "database table is locked",
  "transaction_closed",
];

const activeWriteClients = new WeakSet<object>();
const writeQueues = new WeakMap<object, Promise<void>>();

export const unwrapDatabaseError = (error: unknown): unknown => {
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (typeof current === "object" && current !== null && !seen.has(current)) {
    const record = current as { cause?: unknown; code?: unknown };
    if (record.cause === undefined || (record.code !== undefined && String(record.code).length > 0)) {
      break;
    }
    seen.add(current);
    current = record.cause;
  }
  return current;
};

export const databaseErrorText = (error: unknown): string => {
  const cause = unwrapDatabaseError(error);
  if (typeof cause === "string") return cause.toLowerCase();
  if (typeof cause !== "object" || cause === null) return "";
  const record = cause as { code?: unknown; message?: unknown; name?: unknown };
  const name = typeof record.name === "string" ? record.name : "";
  const code = record.code === undefined ? "" : String(record.code);
  const message = typeof record.message === "string" ? record.message : "";
  return `${name} ${code} ${message}`.toLowerCase();
};

export const isDatabaseConcurrencyConflict = (error: unknown): boolean => {
  const text = databaseErrorText(error);
  return CONCURRENCY_MARKERS.some((marker) => text.includes(marker));
};

export const ensureLocalDatabase = <TFullSchema extends Record<string, unknown>>(
  db: Database<TFullSchema>,
  createError: (code: DatabaseWriteErrorCode) => Error,
): void => {
  if (db.$client.protocol !== "file") throw createError("INVALID_DATABASE_PATH");
};

const acquireWriteSlot = async (client: object): Promise<() => void> => {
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

const runWriteTransaction = async <
  TFullSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TFullSchema>,
  options: DatabaseWriteOptions,
  work: (transaction: DatabaseTransaction<TFullSchema>) => Promise<TResult>,
): Promise<TResult> => {
  let callbackFailed = false;
  let callbackError: unknown;
  try {
    return await db.transaction(async (transaction) => {
      try {
        const row = await transaction.get<{ foreign_keys?: unknown } | unknown[] | undefined>(
          sql`PRAGMA foreign_keys`,
        );
        const flag = Array.isArray(row) ? row[0] : row?.foreign_keys;
        if (Number(flag ?? 0) !== 1) throw options.createError("FOREIGN_KEYS_DISABLED");
        return await work(transaction);
      } catch (error) {
        callbackFailed = true;
        callbackError = error;
        throw error;
      }
    });
  } catch (error) {
    throw options.mapError(callbackFailed ? callbackError : error);
  }
};

export const withWriteTransaction = async <
  TFullSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TFullSchema>,
  options: DatabaseWriteOptions,
  work: (transaction: DatabaseTransaction<TFullSchema>) => Promise<TResult>,
): Promise<TResult> => {
  ensureLocalDatabase(db, options.createError);
  const client = db.$client;
  if (options.serialization === "queue") {
    const release = await acquireWriteSlot(client);
    try {
      return await runWriteTransaction(db, options, work);
    } finally {
      release();
    }
  }
  if (activeWriteClients.has(client)) throw options.createError("CONCURRENCY_CONFLICT");
  activeWriteClients.add(client);
  try {
    return await runWriteTransaction(db, options, work);
  } finally {
    activeWriteClients.delete(client);
  }
};
