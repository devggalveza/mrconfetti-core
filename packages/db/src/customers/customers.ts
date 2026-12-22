import { randomUUID } from "node:crypto";

import type { Client, Row, Transaction } from "@libsql/client";
import { z } from "zod";

import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";

export const CUSTOMER_TYPES = ["individual", "business"] as const;
export const TAX_ID_TYPES = ["nit", "consumidor_final"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export type TaxIdType = (typeof TAX_ID_TYPES)[number];
export type CustomersClient = Client;

export const CUSTOMER_ERROR_CODES = [
  "INVALID_INPUT",
  "INVALID_DATABASE_PATH",
  "CUSTOMER_NOT_FOUND",
  "CUSTOMER_ARCHIVED",
  "ADDRESS_NOT_FOUND",
  "FOREIGN_KEYS_DISABLED",
  "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type CustomerErrorCode = (typeof CUSTOMER_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<CustomerErrorCode, string> = {
  INVALID_INPUT: "Invalid customer operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  CUSTOMER_NOT_FOUND: "Customer not found",
  CUSTOMER_ARCHIVED: "Customer is archived",
  ADDRESS_NOT_FOUND: "Customer delivery address not found",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Customer operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Customer persistence failed",
};

export class CustomerError extends Error {
  readonly code: CustomerErrorCode;
  constructor(code: CustomerErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "CustomerError";
    this.code = code;
  }
}

export const isCustomerError = (error: unknown): error is CustomerError => error instanceof CustomerError;

const TimestampSchema = UtcEpochMsSchema.min(0);
const CustomerTypeSchema = z.enum(CUSTOMER_TYPES);
const TaxIdTypeSchema = z.enum(TAX_ID_TYPES);
const NameSchema = z.string().trim().min(1).max(200);
const PhoneSchema = z.string().trim().min(1).max(40);
const NitSchema = z.string().trim().min(1).max(30);
const AddressLineSchema = z.string().trim().min(1).max(300);
const MunicipioSchema = z.string().trim().min(1).max(100);
const DepartamentoSchema = z.string().trim().min(1).max(100);
const ReferenceSchema = z.string().trim().min(1).max(300);

const CreateCustomerSchema = z.discriminatedUnion("taxIdType", [
  z.object({
    type: CustomerTypeSchema,
    name: NameSchema,
    phone: PhoneSchema.nullable().optional(),
    taxIdType: z.literal("nit"),
    taxId: NitSchema,
    now: TimestampSchema.optional(),
  }),
  z.object({
    type: CustomerTypeSchema,
    name: NameSchema,
    phone: PhoneSchema.nullable().optional(),
    taxIdType: z.literal("consumidor_final"),
    taxId: z.null().optional(),
    now: TimestampSchema.optional(),
  }),
]);

const UpdateCustomerSchema = z
  .object({
    customerId: OpaqueIdSchema,
    type: CustomerTypeSchema.optional(),
    name: NameSchema.optional(),
    phone: PhoneSchema.nullable().optional(),
    taxIdType: TaxIdTypeSchema.optional(),
    taxId: NitSchema.nullable().optional(),
    now: TimestampSchema.optional(),
  })
  .refine(
    (value) =>
      value.type !== undefined ||
      value.name !== undefined ||
      value.phone !== undefined ||
      value.taxIdType !== undefined ||
      value.taxId !== undefined,
  );

const TaxIdPairSchema = z.discriminatedUnion("taxIdType", [
  z.object({ taxIdType: z.literal("nit"), taxId: NitSchema }),
  z.object({ taxIdType: z.literal("consumidor_final"), taxId: z.null() }),
]);

const ArchiveCustomerSchema = z.object({
  customerId: OpaqueIdSchema,
  now: TimestampSchema.optional(),
});

const ListCustomersSchema = z
  .object({
    query: z.string().trim().max(100).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    includeArchived: z.boolean().optional(),
  })
  .optional();

const AddAddressSchema = z.object({
  customerId: OpaqueIdSchema,
  addressLine: AddressLineSchema,
  municipio: MunicipioSchema.nullable().optional(),
  departamento: DepartamentoSchema.nullable().optional(),
  reference: ReferenceSchema.nullable().optional(),
  now: TimestampSchema.optional(),
});

const UpdateAddressSchema = z
  .object({
    customerId: OpaqueIdSchema,
    addressId: OpaqueIdSchema,
    addressLine: AddressLineSchema.optional(),
    municipio: MunicipioSchema.nullable().optional(),
    departamento: DepartamentoSchema.nullable().optional(),
    reference: ReferenceSchema.nullable().optional(),
    now: TimestampSchema.optional(),
  })
  .refine(
    (value) =>
      value.addressLine !== undefined ||
      value.municipio !== undefined ||
      value.departamento !== undefined ||
      value.reference !== undefined,
  );

const ArchiveAddressSchema = z.object({
  customerId: OpaqueIdSchema,
  addressId: OpaqueIdSchema,
  now: TimestampSchema.optional(),
});

export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;
export type ArchiveCustomerInput = z.infer<typeof ArchiveCustomerSchema>;
export type UnarchiveCustomerInput = ArchiveCustomerInput;
export type ListCustomersInput = z.infer<typeof ListCustomersSchema>;
export type AddAddressInput = z.infer<typeof AddAddressSchema>;
export type UpdateAddressInput = z.infer<typeof UpdateAddressSchema>;
export type ArchiveAddressInput = z.infer<typeof ArchiveAddressSchema>;
export type UnarchiveAddressInput = ArchiveAddressInput;

export interface CustomerView {
  id: string;
  type: CustomerType;
  name: string;
  phone: string | null;
  taxIdType: TaxIdType;
  taxId: string | null;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface DeliveryAddressView {
  id: string;
  customerId: string;
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CustomerDetailView extends CustomerView {
  addresses: DeliveryAddressView[];
}

const activeWriteClients = new WeakSet<Client>();

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new CustomerError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): CustomerError => {
  if (isCustomerError(error)) return error;
  const text = error instanceof Error
    ? `${String((error as { code?: unknown }).code ?? "")} ${error.message}`.toLowerCase()
    : typeof error === "string"
      ? error.toLowerCase()
      : "";
  const concurrency = [
    "sqlite_busy",
    "sqlite_locked",
    "database is locked",
    "database table is locked",
    "transaction_closed",
  ];
  if (concurrency.some((marker) => text.includes(marker))) return new CustomerError("CONCURRENCY_CONFLICT");
  return new CustomerError("PERSISTENCE_FAILED");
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

const withCustomersWriteTransaction = async <T>(
  client: CustomersClient,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> => {
  if (client.protocol !== "file") throw new CustomerError("INVALID_DATABASE_PATH");
  if (activeWriteClients.has(client)) throw new CustomerError("CONCURRENCY_CONFLICT");
  activeWriteClients.add(client);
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
      if (Number(flag?.foreign_keys ?? flag?.[0] ?? 0) !== 1) throw new CustomerError("FOREIGN_KEYS_DISABLED");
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
    activeWriteClients.delete(client);
  }
};

const ensureReadable = (client: CustomersClient): void => {
  if (client.protocol !== "file") throw new CustomerError("INVALID_DATABASE_PATH");
};

const CUSTOMER_COLUMNS = "id, type, name, phone, tax_id_type, tax_id, archived_at, created_at, updated_at";
const ADDRESS_COLUMNS = "id, customer_id, address_line, municipio, departamento, reference, archived_at, created_at, updated_at";

const nullableText = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

const nullableNumber = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

const readCustomer = (row: Row): CustomerView => ({
  id: String(row.id),
  type: String(row.type) as CustomerType,
  name: String(row.name),
  phone: nullableText(row.phone),
  taxIdType: String(row.tax_id_type) as TaxIdType,
  taxId: nullableText(row.tax_id),
  archivedAt: nullableNumber(row.archived_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const readAddress = (row: Row): DeliveryAddressView => ({
  id: String(row.id),
  customerId: String(row.customer_id),
  addressLine: String(row.address_line),
  municipio: nullableText(row.municipio),
  departamento: nullableText(row.departamento),
  reference: nullableText(row.reference),
  archivedAt: nullableNumber(row.archived_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

export const createCustomer = async (
  client: CustomersClient,
  input: CreateCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(CreateCustomerSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  const view: CustomerView = {
    id,
    type: data.type,
    name: data.name,
    phone: data.phone ?? null,
    taxIdType: data.taxIdType,
    taxId: data.taxId ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  return withCustomersWriteTransaction(client, async (transaction) => {
    await transaction.execute({
      sql: "INSERT INTO customer (id, type, name, phone, tax_id_type, tax_id, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)",
      args: [
        view.id,
        view.type,
        view.name,
        view.phone,
        view.taxIdType,
        view.taxId,
        view.createdAt,
        view.updatedAt,
      ],
    });
    return view;
  });
};

export const updateCustomer = async (
  client: CustomersClient,
  input: UpdateCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(UpdateCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE id = ?`,
      args: [data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    const existing = readCustomer(existingRow);
    if (existing.archivedAt !== null) throw new CustomerError("CUSTOMER_ARCHIVED");
    const taxIdType = data.taxIdType ?? existing.taxIdType;
    const taxId = data.taxId !== undefined ? data.taxId : existing.taxId;
    const taxIdPair = parseInput(TaxIdPairSchema, { taxIdType, taxId });
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const updated: CustomerView = {
      ...existing,
      type: data.type ?? existing.type,
      name: data.name ?? existing.name,
      phone: data.phone !== undefined ? data.phone : existing.phone,
      taxIdType: taxIdPair.taxIdType,
      taxId: taxIdPair.taxId,
      updatedAt,
    };
    const update = await transaction.execute({
      sql: "UPDATE customer SET type = ?, name = ?, phone = ?, tax_id_type = ?, tax_id = ?, updated_at = ? WHERE id = ?",
      args: [
        updated.type,
        updated.name,
        updated.phone,
        updated.taxIdType,
        updated.taxId,
        updated.updatedAt,
        updated.id,
      ],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const archiveCustomer = async (
  client: CustomersClient,
  input: ArchiveCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(ArchiveCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE id = ?`,
      args: [data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    const existing = readCustomer(existingRow);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: CustomerView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction.execute({
      sql: "UPDATE customer SET archived_at = ?, updated_at = ? WHERE id = ?",
      args: [archived.archivedAt, archived.updatedAt, archived.id],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveCustomer = async (
  client: CustomersClient,
  input: UnarchiveCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(ArchiveCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE id = ?`,
      args: [data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    const existing = readCustomer(existingRow);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE customer SET archived_at = NULL, updated_at = ? WHERE id = ?",
      args: [updatedAt, existing.id],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const getCustomer = async (
  client: CustomersClient,
  customerId: string,
): Promise<CustomerDetailView | null> => {
  const id = parseInput(OpaqueIdSchema, customerId);
  ensureReadable(client);
  try {
    const customerResult = await client.execute({
      sql: `SELECT ${CUSTOMER_COLUMNS} FROM customer WHERE id = ?`,
      args: [id],
    });
    const row = customerResult.rows[0];
    if (!row) return null;
    const addressResult = await client.execute({
      sql: `SELECT ${ADDRESS_COLUMNS} FROM customer_delivery_address WHERE customer_id = ? ORDER BY created_at, id`,
      args: [id],
    });
    return {
      ...readCustomer(row),
      addresses: addressResult.rows.map(readAddress),
    };
  } catch (error) {
    throw mapError(error);
  }
};

export const listCustomers = async (
  client: CustomersClient,
  input?: ListCustomersInput,
): Promise<CustomerView[]> => {
  const data = parseInput(ListCustomersSchema, input);
  ensureReadable(client);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const limit = data?.limit ?? 50;
  const includeArchived = data?.includeArchived ?? false;
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (!includeArchived) where.push("archived_at is null");
  if (query !== undefined) {
    const needle = query.toLowerCase();
    where.push(
      "(instr(lower(name), ?) > 0 or instr(lower(coalesce(phone, '')), ?) > 0 or instr(lower(coalesce(tax_id, '')), ?) > 0)",
    );
    args.push(needle, needle, needle);
  }
  args.push(limit);
  const whereClause = where.length > 0 ? ` WHERE ${where.join(" AND ")}` : "";
  try {
    const result = await client.execute({
      sql: `SELECT ${CUSTOMER_COLUMNS} FROM customer${whereClause} ORDER BY created_at, id LIMIT ?`,
      args,
    });
    return result.rows.map(readCustomer);
  } catch (error) {
    throw mapError(error);
  }
};

export const addCustomerAddress = async (
  client: CustomersClient,
  input: AddAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(AddAddressSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  const view: DeliveryAddressView = {
    id,
    customerId: data.customerId,
    addressLine: data.addressLine,
    municipio: data.municipio ?? null,
    departamento: data.departamento ?? null,
    reference: data.reference ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  return withCustomersWriteTransaction(client, async (transaction) => {
    const customerRow = await transaction.execute({
      sql: "SELECT id, archived_at FROM customer WHERE id = ?",
      args: [view.customerId],
    });
    const existingCustomer = customerRow.rows[0];
    if (!existingCustomer) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (nullableNumber(existingCustomer.archived_at) !== null) {
      throw new CustomerError("CUSTOMER_ARCHIVED");
    }
    await transaction.execute({
      sql: "INSERT INTO customer_delivery_address (id, customer_id, address_line, municipio, departamento, reference, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)",
      args: [
        view.id,
        view.customerId,
        view.addressLine,
        view.municipio,
        view.departamento,
        view.reference,
        view.createdAt,
        view.updatedAt,
      ],
    });
    return view;
  });
};

export const updateCustomerAddress = async (
  client: CustomersClient,
  input: UpdateAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(UpdateAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${ADDRESS_COLUMNS} FROM customer_delivery_address WHERE id = ? AND customer_id = ?`,
      args: [data.addressId, data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const customerResult = await transaction.execute({
      sql: "SELECT archived_at FROM customer WHERE id = ?",
      args: [data.customerId],
    });
    const customerRow = customerResult.rows[0];
    if (!customerRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (nullableNumber(customerRow.archived_at) !== null) {
      throw new CustomerError("CUSTOMER_ARCHIVED");
    }
    const existing = readAddress(existingRow);
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const updated: DeliveryAddressView = {
      ...existing,
      addressLine: data.addressLine ?? existing.addressLine,
      municipio: data.municipio !== undefined ? data.municipio : existing.municipio,
      departamento: data.departamento !== undefined ? data.departamento : existing.departamento,
      reference: data.reference !== undefined ? data.reference : existing.reference,
      updatedAt,
    };
    const update = await transaction.execute({
      sql: "UPDATE customer_delivery_address SET address_line = ?, municipio = ?, departamento = ?, reference = ?, updated_at = ? WHERE id = ?",
      args: [
        updated.addressLine,
        updated.municipio,
        updated.departamento,
        updated.reference,
        updated.updatedAt,
        updated.id,
      ],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const archiveCustomerAddress = async (
  client: CustomersClient,
  input: ArchiveAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(ArchiveAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${ADDRESS_COLUMNS} FROM customer_delivery_address WHERE id = ? AND customer_id = ?`,
      args: [data.addressId, data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const existing = readAddress(existingRow);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: DeliveryAddressView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction.execute({
      sql: "UPDATE customer_delivery_address SET archived_at = ?, updated_at = ? WHERE id = ?",
      args: [archived.archivedAt, archived.updatedAt, archived.id],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveCustomerAddress = async (
  client: CustomersClient,
  input: UnarchiveAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(ArchiveAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(client, async (transaction) => {
    const existingResult = await transaction.execute({
      sql: `SELECT ${ADDRESS_COLUMNS} FROM customer_delivery_address WHERE id = ? AND customer_id = ?`,
      args: [data.addressId, data.customerId],
    });
    const existingRow = existingResult.rows[0];
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const customerResult = await transaction.execute({
      sql: "SELECT archived_at FROM customer WHERE id = ?",
      args: [data.customerId],
    });
    const customerRow = customerResult.rows[0];
    if (!customerRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (nullableNumber(customerRow.archived_at) !== null) {
      throw new CustomerError("CUSTOMER_ARCHIVED");
    }
    const existing = readAddress(existingRow);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE customer_delivery_address SET archived_at = NULL, updated_at = ? WHERE id = ?",
      args: [updatedAt, existing.id],
    });
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};
