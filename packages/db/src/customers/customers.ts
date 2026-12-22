import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import {
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import { customer, customerDeliveryAddress } from "./schema";

export const CUSTOMER_TYPES = ["individual", "business"] as const;
export const TAX_ID_TYPES = ["nit", "consumidor_final"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export type TaxIdType = (typeof TAX_ID_TYPES)[number];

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

type CustomerRow = typeof customer.$inferSelect;
type AddressRow = typeof customerDeliveryAddress.$inferSelect;

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new CustomerError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): CustomerError => {
  if (isCustomerError(error)) return error;
  if (isDatabaseConcurrencyConflict(error)) return new CustomerError("CONCURRENCY_CONFLICT");
  return new CustomerError("PERSISTENCE_FAILED");
};

const withCustomersWriteTransaction = <
  TSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<TResult>,
): Promise<TResult> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new CustomerError(code),
      mapError,
    },
    work,
  );

const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new CustomerError(code));
};

const readCustomer = (row: CustomerRow): CustomerView => ({
  id: row.id,
  type: row.type as CustomerType,
  name: row.name,
  phone: row.phone,
  taxIdType: row.taxIdType as TaxIdType,
  taxId: row.taxId,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const readAddress = (row: AddressRow): DeliveryAddressView => ({
  id: row.id,
  customerId: row.customerId,
  addressLine: row.addressLine,
  municipio: row.municipio,
  departamento: row.departamento,
  reference: row.reference,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

export const createCustomer = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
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
  return withCustomersWriteTransaction(db, async (transaction) => {
    await transaction.insert(customer).values({
      id: view.id,
      type: view.type,
      name: view.name,
      phone: view.phone,
      taxIdType: view.taxIdType,
      taxId: view.taxId,
      archivedAt: null,
      createdAt: new Date(view.createdAt),
      updatedAt: new Date(view.updatedAt),
    });
    return view;
  });
};

export const updateCustomer = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdateCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(UpdateCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customer)
      .where(eq(customer.id, data.customerId));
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
    const update = await transaction
      .update(customer)
      .set({
        type: updated.type,
        name: updated.name,
        phone: updated.phone,
        taxIdType: updated.taxIdType,
        taxId: updated.taxId,
        updatedAt: new Date(updated.updatedAt),
      })
      .where(eq(customer.id, updated.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const archiveCustomer = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: ArchiveCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(ArchiveCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customer)
      .where(eq(customer.id, data.customerId));
    if (!existingRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    const existing = readCustomer(existingRow);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: CustomerView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction
      .update(customer)
      .set({
        archivedAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
      })
      .where(eq(customer.id, archived.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveCustomer = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UnarchiveCustomerInput,
): Promise<CustomerView> => {
  const data = parseInput(ArchiveCustomerSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customer)
      .where(eq(customer.id, data.customerId));
    if (!existingRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    const existing = readCustomer(existingRow);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(customer)
      .set({ archivedAt: null, updatedAt: new Date(updatedAt) })
      .where(eq(customer.id, existing.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const getCustomer = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  customerId: string,
): Promise<CustomerDetailView | null> => {
  const id = parseInput(OpaqueIdSchema, customerId);
  ensureReadable(db);
  try {
    const [row] = await db.select().from(customer).where(eq(customer.id, id));
    if (!row) return null;
    const addressRows = await db
      .select()
      .from(customerDeliveryAddress)
      .where(eq(customerDeliveryAddress.customerId, id))
      .orderBy(asc(customerDeliveryAddress.createdAt), asc(customerDeliveryAddress.id));
    return {
      ...readCustomer(row),
      addresses: addressRows.map(readAddress),
    };
  } catch (error) {
    throw mapError(error);
  }
};

export const listCustomers = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListCustomersInput,
): Promise<CustomerView[]> => {
  const data = parseInput(ListCustomersSchema, input);
  ensureReadable(db);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const limit = data?.limit ?? 50;
  const includeArchived = data?.includeArchived ?? false;
  const conditions: SQL[] = [];
  if (!includeArchived) conditions.push(isNull(customer.archivedAt));
  if (query !== undefined) {
    const needle = query.toLowerCase();
    conditions.push(
      sql`(instr(lower(${customer.name}), ${needle}) > 0 or instr(lower(coalesce(${customer.phone}, '')), ${needle}) > 0 or instr(lower(coalesce(${customer.taxId}, '')), ${needle}) > 0)`,
    );
  }
  try {
    const rows = await db
      .select()
      .from(customer)
      .where(and(...conditions))
      .orderBy(asc(customer.createdAt), asc(customer.id))
      .limit(limit);
    return rows.map(readCustomer);
  } catch (error) {
    throw mapError(error);
  }
};

export const addCustomerAddress = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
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
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingCustomer] = await transaction
      .select({ id: customer.id, archivedAt: customer.archivedAt })
      .from(customer)
      .where(eq(customer.id, view.customerId));
    if (!existingCustomer) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (existingCustomer.archivedAt !== null) {
      throw new CustomerError("CUSTOMER_ARCHIVED");
    }
    await transaction.insert(customerDeliveryAddress).values({
      id: view.id,
      customerId: view.customerId,
      addressLine: view.addressLine,
      municipio: view.municipio,
      departamento: view.departamento,
      reference: view.reference,
      archivedAt: null,
      createdAt: new Date(view.createdAt),
      updatedAt: new Date(view.updatedAt),
    });
    return view;
  });
};

export const updateCustomerAddress = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdateAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(UpdateAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customerDeliveryAddress)
      .where(
        and(
          eq(customerDeliveryAddress.id, data.addressId),
          eq(customerDeliveryAddress.customerId, data.customerId),
        ),
      );
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const [customerRow] = await transaction
      .select({ archivedAt: customer.archivedAt })
      .from(customer)
      .where(eq(customer.id, data.customerId));
    if (!customerRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (customerRow.archivedAt !== null) {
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
    const update = await transaction
      .update(customerDeliveryAddress)
      .set({
        addressLine: updated.addressLine,
        municipio: updated.municipio,
        departamento: updated.departamento,
        reference: updated.reference,
        updatedAt: new Date(updated.updatedAt),
      })
      .where(eq(customerDeliveryAddress.id, updated.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const archiveCustomerAddress = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: ArchiveAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(ArchiveAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customerDeliveryAddress)
      .where(
        and(
          eq(customerDeliveryAddress.id, data.addressId),
          eq(customerDeliveryAddress.customerId, data.customerId),
        ),
      );
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const existing = readAddress(existingRow);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: DeliveryAddressView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction
      .update(customerDeliveryAddress)
      .set({
        archivedAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
      })
      .where(eq(customerDeliveryAddress.id, archived.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveCustomerAddress = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UnarchiveAddressInput,
): Promise<DeliveryAddressView> => {
  const data = parseInput(ArchiveAddressSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCustomersWriteTransaction(db, async (transaction) => {
    const [existingRow] = await transaction
      .select()
      .from(customerDeliveryAddress)
      .where(
        and(
          eq(customerDeliveryAddress.id, data.addressId),
          eq(customerDeliveryAddress.customerId, data.customerId),
        ),
      );
    if (!existingRow) throw new CustomerError("ADDRESS_NOT_FOUND");
    const [customerRow] = await transaction
      .select({ archivedAt: customer.archivedAt })
      .from(customer)
      .where(eq(customer.id, data.customerId));
    if (!customerRow) throw new CustomerError("CUSTOMER_NOT_FOUND");
    if (customerRow.archivedAt !== null) {
      throw new CustomerError("CUSTOMER_ARCHIVED");
    }
    const existing = readAddress(existingRow);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(customerDeliveryAddress)
      .set({ archivedAt: null, updatedAt: new Date(updatedAt) })
      .where(eq(customerDeliveryAddress.id, existing.id));
    if (update.rowsAffected !== 1) throw new CustomerError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};
