import { randomUUID } from "node:crypto";

import type { Client, Row, Transaction } from "@libsql/client";
import { z } from "zod";

import { CentavosSchema, OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";

export const CATALOG_PACKAGING_TYPES = ["closed_packaging", "loose_units"] as const;
export type CatalogPackagingType = (typeof CATALOG_PACKAGING_TYPES)[number];
export type CatalogClient = Client;
export type CatalogProjection = "sales" | "administration";

export const CATALOG_ERROR_CODES = [
  "INVALID_INPUT", "INVALID_DATABASE_PATH", "PRODUCT_NOT_FOUND", "VARIANT_NOT_FOUND",
  "PRESENTATION_NOT_FOUND", "DUPLICATE_VARIANT", "DUPLICATE_PRESENTATION",
  "PRESENTATION_HAS_STOCK_MOVEMENTS", "PRODUCT_ARCHIVED", "VARIANT_ARCHIVED",
  "PRESENTATION_ARCHIVED", "FOREIGN_KEYS_DISABLED", "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type CatalogErrorCode = (typeof CATALOG_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<CatalogErrorCode, string> = {
  INVALID_INPUT: "Invalid catalog operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  PRODUCT_NOT_FOUND: "Catalog product not found",
  VARIANT_NOT_FOUND: "Catalog variant not found",
  PRESENTATION_NOT_FOUND: "Catalog presentation not found",
  DUPLICATE_VARIANT: "Catalog variant combination already exists for product",
  DUPLICATE_PRESENTATION: "Catalog presentation combination already exists for variant",
  PRESENTATION_HAS_STOCK_MOVEMENTS:
    "Catalog presentation with stock movements cannot change packaging or units",
  PRODUCT_ARCHIVED: "Catalog product is archived",
  VARIANT_ARCHIVED: "Catalog variant is archived",
  PRESENTATION_ARCHIVED: "Catalog presentation is archived",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Catalog operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Catalog persistence failed",
};

export class CatalogError extends Error {
  readonly code: CatalogErrorCode;
  constructor(code: CatalogErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "CatalogError";
    this.code = code;
  }
}

export const isCatalogError = (error: unknown): error is CatalogError => error instanceof CatalogError;

const NonNegativeCentavosSchema = CentavosSchema.min(0);
const TimestampSchema = UtcEpochMsSchema.min(0);
const AttributeSchema = z.string().trim().min(1).optional();
const CreateProductSchema = z.object({ name: z.string().trim().min(1), now: TimestampSchema.optional() });
const AddVariantSchema = z.object({
  productId: OpaqueIdSchema, size: AttributeSchema, color: AttributeSchema,
  design: AttributeSchema, material: AttributeSchema, now: TimestampSchema.optional(),
});
const AddPresentationSchema = z.object({
  variantId: OpaqueIdSchema, packagingType: z.enum(CATALOG_PACKAGING_TYPES),
  unitsPerPresentation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  soldOnlyComplete: z.boolean(), now: TimestampSchema.optional(),
});
const UpdatePresentationPricesSchema = z.object({
  presentationId: OpaqueIdSchema, sellingPriceCentavos: NonNegativeCentavosSchema.optional(),
  costCentavos: NonNegativeCentavosSchema.optional(), now: TimestampSchema.optional(),
}).refine((value) => value.sellingPriceCentavos !== undefined || value.costCentavos !== undefined);
const UpdateProductSchema = z.object({
  productId: OpaqueIdSchema, name: z.string().trim().min(1), now: TimestampSchema.optional(),
});
const UpdateVariantSchema = z.object({
  variantId: OpaqueIdSchema,
  size: z.string().trim().min(1).nullable().optional(),
  color: z.string().trim().min(1).nullable().optional(),
  design: z.string().trim().min(1).nullable().optional(),
  material: z.string().trim().min(1).nullable().optional(),
  now: TimestampSchema.optional(),
}).refine(
  (value) =>
    value.size !== undefined ||
    value.color !== undefined ||
    value.design !== undefined ||
    value.material !== undefined,
);
const UpdatePresentationSchema = z.object({
  presentationId: OpaqueIdSchema,
  packagingType: z.enum(CATALOG_PACKAGING_TYPES).optional(),
  unitsPerPresentation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  soldOnlyComplete: z.boolean().optional(),
  now: TimestampSchema.optional(),
}).refine(
  (value) =>
    value.packagingType !== undefined ||
    value.unitsPerPresentation !== undefined ||
    value.soldOnlyComplete !== undefined,
);
const ArchiveProductSchema = z.object({
  productId: OpaqueIdSchema,
  now: TimestampSchema.optional(),
});
const ArchiveVariantSchema = z.object({
  variantId: OpaqueIdSchema,
  now: TimestampSchema.optional(),
});
const ArchivePresentationSchema = z.object({
  presentationId: OpaqueIdSchema,
  now: TimestampSchema.optional(),
});
const ListCatalogSchema = z
  .object({
    query: z.string().trim().max(100).optional(),
    includeArchived: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional(),
    after: OpaqueIdSchema.optional(),
  })
  .optional();

export type CreateProductInput = z.infer<typeof CreateProductSchema>;
export type AddVariantInput = z.infer<typeof AddVariantSchema>;
export type AddPresentationInput = z.infer<typeof AddPresentationSchema>;
export type UpdatePresentationPricesInput = z.infer<typeof UpdatePresentationPricesSchema>;
export type UpdateProductInput = z.infer<typeof UpdateProductSchema>;
export type UpdateVariantInput = z.infer<typeof UpdateVariantSchema>;
export type UpdatePresentationInput = z.infer<typeof UpdatePresentationSchema>;
export type ArchiveProductInput = z.infer<typeof ArchiveProductSchema>;
export type UnarchiveProductInput = ArchiveProductInput;
export type ArchiveVariantInput = z.infer<typeof ArchiveVariantSchema>;
export type UnarchiveVariantInput = ArchiveVariantInput;
export type ArchivePresentationInput = z.infer<typeof ArchivePresentationSchema>;
export type UnarchivePresentationInput = ArchivePresentationInput;
export type ListCatalogInput = z.infer<typeof ListCatalogSchema>;

export interface ProductView {
  id: string;
  name: string;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
export interface VariantView {
  id: string; productId: string; size: string | null; color: string | null;
  design: string | null; material: string | null; archivedAt: number | null;
  createdAt: number; updatedAt: number;
}
export interface SalesPresentationView {
  id: string; variantId: string; packagingType: CatalogPackagingType; unitsPerPresentation: number;
  soldOnlyComplete: boolean; sellingPriceCentavos: number | null; archivedAt: number | null;
  createdAt: number; updatedAt: number;
}
export interface AdministrationPresentationView extends SalesPresentationView {
  costCentavos: number | null;
}
export type PresentationFor<P extends CatalogProjection> = P extends "administration"
  ? AdministrationPresentationView
  : SalesPresentationView;
export interface VariantFor<P extends CatalogProjection> extends VariantView {
  presentations: PresentationFor<P>[];
}
export interface ProductFor<P extends CatalogProjection> extends ProductView {
  variants: VariantFor<P>[];
}

const activeWriteClients = new WeakSet<Client>();

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new CatalogError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): CatalogError => {
  if (isCatalogError(error)) return error;
  const text = error instanceof Error
    ? `${String((error as { code?: unknown }).code ?? "")} ${error.message}`.toLowerCase()
    : typeof error === "string" ? error.toLowerCase() : "";
  const concurrency = ["sqlite_busy", "sqlite_locked", "database is locked", "database table is locked", "transaction_closed"];
  if (concurrency.some((marker) => text.includes(marker))) return new CatalogError("CONCURRENCY_CONFLICT");
  if (
    text.includes("catalog_variant_combination_idx") ||
    text.includes("unique constraint failed: catalog_variant.")
  ) {
    return new CatalogError("DUPLICATE_VARIANT");
  }
  if (
    text.includes("catalog_presentation_combination_idx") ||
    text.includes("unique constraint failed: catalog_presentation.")
  ) {
    return new CatalogError("DUPLICATE_PRESENTATION");
  }
  return new CatalogError("PERSISTENCE_FAILED");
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

const withCatalogWriteTransaction = async <T>(
  client: CatalogClient,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> => {
  if (client.protocol !== "file") throw new CatalogError("INVALID_DATABASE_PATH");
  if (activeWriteClients.has(client)) throw new CatalogError("CONCURRENCY_CONFLICT");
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
      if (Number(flag?.foreign_keys ?? flag?.[0] ?? 0) !== 1) throw new CatalogError("FOREIGN_KEYS_DISABLED");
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

const nullableNumber = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

const readProduct = (row: Row): ProductView => ({
  id: String(row.id),
  name: String(row.name),
  archivedAt: nullableNumber(row.archived_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const readVariant = (row: Row): VariantView => ({
  id: String(row.id),
  productId: String(row.product_id),
  size: row.size === null ? null : String(row.size),
  color: row.color === null ? null : String(row.color),
  design: row.design === null ? null : String(row.design),
  material: row.material === null ? null : String(row.material),
  archivedAt: nullableNumber(row.archived_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const readPresentation = (row: Row): AdministrationPresentationView => ({
  id: String(row.id),
  variantId: String(row.variant_id),
  packagingType: String(row.packaging_type) as CatalogPackagingType,
  unitsPerPresentation: Number(row.units_per_presentation),
  soldOnlyComplete: Number(row.sold_only_complete) === 1,
  sellingPriceCentavos: nullableNumber(row.selling_price_centavos),
  costCentavos: nullableNumber(row.cost_centavos),
  archivedAt: nullableNumber(row.archived_at),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const withoutCost = (presentation: AdministrationPresentationView): SalesPresentationView => ({
  id: presentation.id,
  variantId: presentation.variantId,
  packagingType: presentation.packagingType,
  unitsPerPresentation: presentation.unitsPerPresentation,
  soldOnlyComplete: presentation.soldOnlyComplete,
  sellingPriceCentavos: presentation.sellingPriceCentavos,
  archivedAt: presentation.archivedAt,
  createdAt: presentation.createdAt,
  updatedAt: presentation.updatedAt,
});

const ensureReadable = (client: CatalogClient): void => {
  if (client.protocol !== "file") throw new CatalogError("INVALID_DATABASE_PATH");
};

const PRODUCT_COLUMNS = "id, name, archived_at, created_at, updated_at";
const VARIANT_COLUMNS =
  "id, product_id, size, color, design, material, archived_at, created_at, updated_at";
const ADMINISTRATION_PRESENTATION_COLUMNS =
  "p.id, p.variant_id, p.packaging_type, p.units_per_presentation, p.sold_only_complete, p.selling_price_centavos, p.cost_centavos, p.archived_at, p.created_at, p.updated_at";
const SALES_PRESENTATION_COLUMNS =
  "p.id, p.variant_id, p.packaging_type, p.units_per_presentation, p.sold_only_complete, p.selling_price_centavos, p.archived_at, p.created_at, p.updated_at";

const assembleCatalog = <P extends CatalogProjection>(
  productRows: Row[],
  variantRows: Row[],
  presentationRows: Row[],
  projection: P,
): ProductFor<P>[] => {
  const presentationsByVariant = new Map<string, SalesPresentationView[]>();
  for (const row of presentationRows) {
    const full = readPresentation(row);
    const presentation = projection === "administration" ? full : withoutCost(full);
    const list = presentationsByVariant.get(full.variantId) ?? [];
    list.push(presentation);
    presentationsByVariant.set(full.variantId, list);
  }
  const variantsByProduct = new Map<string, VariantView[]>();
  for (const row of variantRows) {
    const variant = readVariant(row);
    const list = variantsByProduct.get(variant.productId) ?? [];
    list.push(variant);
    variantsByProduct.set(variant.productId, list);
  }
  const products = productRows.map((row) => {
    const product = readProduct(row);
    return {
      ...product,
      variants: (variantsByProduct.get(product.id) ?? []).map((variant) => ({
        ...variant,
        presentations: presentationsByVariant.get(variant.id) ?? [],
      })),
    };
  });
  return products as ProductFor<P>[];
};

const loadCatalogDetail = async <P extends CatalogProjection>(
  client: CatalogClient,
  projection: P,
  productId: string,
): Promise<ProductFor<P>[]> => {
  ensureReadable(client);
  try {
    const productRows = await client.execute({
      sql: `SELECT ${PRODUCT_COLUMNS} FROM catalog_product WHERE id = ? ORDER BY created_at, id`,
      args: [productId],
    });
    const variantRows = await client.execute({
      sql: `SELECT ${VARIANT_COLUMNS} FROM catalog_variant WHERE product_id = ? ORDER BY created_at, id`,
      args: [productId],
    });
    const presentationColumns = projection === "administration"
      ? ADMINISTRATION_PRESENTATION_COLUMNS
      : SALES_PRESENTATION_COLUMNS;
    const presentationRows = await client.execute({
      sql: `SELECT ${presentationColumns} FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id WHERE v.product_id = ? ORDER BY p.created_at, p.id`,
      args: [productId],
    });
    return assembleCatalog(
      productRows.rows,
      variantRows.rows,
      presentationRows.rows,
      projection,
    );
  } catch (error) {
    throw mapError(error);
  }
};

const readListingPage = async <P extends CatalogProjection>(
  client: CatalogClient,
  projection: P,
  includeArchived: boolean,
  whereClause: string,
  args: Array<string | number>,
  limit: number | undefined,
): Promise<ProductFor<P>[]> => {
  const limitClause = limit !== undefined ? " LIMIT ?" : "";
  const statementArgs = limit !== undefined ? [...args, limit] : args;
  const pageSql = `SELECT id FROM catalog_product${whereClause} ORDER BY created_at, id${limitClause}`;
  const productSql = `SELECT ${PRODUCT_COLUMNS} FROM catalog_product${whereClause} ORDER BY created_at, id${limitClause}`;
  const variantSql = includeArchived
    ? `SELECT ${VARIANT_COLUMNS} FROM catalog_variant WHERE product_id IN (${pageSql}) ORDER BY created_at, id`
    : `SELECT v.id, v.product_id, v.size, v.color, v.design, v.material, v.archived_at, v.created_at, v.updated_at FROM catalog_variant AS v JOIN (${pageSql}) AS page ON page.id = v.product_id WHERE v.archived_at IS NULL ORDER BY v.created_at, v.id`;
  const presentationColumns = projection === "administration"
    ? ADMINISTRATION_PRESENTATION_COLUMNS
    : SALES_PRESENTATION_COLUMNS;
  const presentationSql = includeArchived
    ? `SELECT ${presentationColumns} FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id WHERE v.product_id IN (${pageSql}) ORDER BY p.created_at, p.id`
    : `SELECT ${presentationColumns} FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id JOIN (${pageSql}) AS page ON page.id = v.product_id WHERE p.archived_at IS NULL AND v.archived_at IS NULL ORDER BY p.created_at, p.id`;
  const resultSets = await client.batch(
    [
      { sql: productSql, args: statementArgs },
      { sql: variantSql, args: statementArgs },
      { sql: presentationSql, args: statementArgs },
    ],
    "read",
  );
  return assembleCatalog(
    resultSets[0]?.rows ?? [],
    resultSets[1]?.rows ?? [],
    resultSets[2]?.rows ?? [],
    projection,
  );
};

const loadCatalogListing = async <P extends CatalogProjection>(
  client: CatalogClient,
  projection: P,
  input?: ListCatalogInput,
): Promise<ProductFor<P>[]> => {
  const data = parseInput(ListCatalogSchema, input);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const includeArchived = data?.includeArchived ?? false;
  const limit = data?.limit;
  const after = data?.after;
  ensureReadable(client);
  try {
    let anchor: { createdAt: number; id: string } | null = null;
    if (after !== undefined) {
      const anchorResult = await client.execute({
        sql: "SELECT id, created_at FROM catalog_product WHERE id = ?",
        args: [after],
      });
      const anchorRow = anchorResult.rows[0];
      if (!anchorRow) throw new CatalogError("INVALID_INPUT");
      anchor = { createdAt: Number(anchorRow.created_at), id: String(anchorRow.id) };
    }
    const productWhere: string[] = [];
    const productArgs: Array<string | number> = [];
    if (!includeArchived) productWhere.push("archived_at IS NULL");
    if (anchor !== null) {
      productWhere.push("(created_at > ? OR (created_at = ? AND id > ?))");
      productArgs.push(anchor.createdAt, anchor.createdAt, anchor.id);
    }
    const whereClause = productWhere.length > 0 ? ` WHERE ${productWhere.join(" AND ")}` : "";
    const foldedQuery = query?.toLowerCase();
    if (foldedQuery === undefined) {
      return readListingPage(
        client,
        projection,
        includeArchived,
        whereClause,
        productArgs,
        limit,
      );
    }
    const archivePrefix = includeArchived ? "" : "archived_at IS NULL AND ";
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidates = await client.execute({
        sql: `SELECT id, name FROM catalog_product${whereClause} ORDER BY created_at, id`,
        args: productArgs,
      });
      const matchingIds = candidates.rows
        .filter((row) => String(row.name).toLowerCase().includes(foldedQuery))
        .map((row) => String(row.id));
      const pageIds = limit === undefined ? matchingIds : matchingIds.slice(0, limit);
      if (pageIds.length === 0) return assembleCatalog([], [], [], projection);
      const placeholders = pageIds.map(() => "?").join(", ");
      const pageWhereClause = ` WHERE ${archivePrefix}id IN (${placeholders})`;
      const page = await readListingPage(
        client,
        projection,
        includeArchived,
        pageWhereClause,
        pageIds,
        undefined,
      );
      const stable =
        page.length === pageIds.length &&
        page.every((product) => product.name.toLowerCase().includes(foldedQuery));
      if (stable) return page;
      if (attempt < 2) continue;
      throw new CatalogError("CONCURRENCY_CONFLICT");
    }
    return [];
  } catch (error) {
    throw mapError(error);
  }
};

export const createProduct = async (client: CatalogClient, input: CreateProductInput): Promise<ProductView> => {
  const data = parseInput(CreateProductSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(client, async (transaction) => {
    await transaction.execute({
      sql: "INSERT INTO catalog_product (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      args: [id, data.name, now, now],
    });
    return { id, name: data.name, archivedAt: null, createdAt: now, updatedAt: now };
  });
};

export const addVariant = async (client: CatalogClient, input: AddVariantInput): Promise<VariantView> => {
  const data = parseInput(AddVariantSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const product = await transaction.execute({
      sql: "SELECT id, archived_at FROM catalog_product WHERE id = ?",
      args: [data.productId],
    });
    const productRow = product.rows[0];
    if (!productRow) throw new CatalogError("PRODUCT_NOT_FOUND");
    if (nullableNumber(productRow.archived_at) !== null) {
      throw new CatalogError("PRODUCT_ARCHIVED");
    }
    const variant: VariantView = {
      id,
      productId: data.productId,
      size: data.size ?? null,
      color: data.color ?? null,
      design: data.design ?? null,
      material: data.material ?? null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await transaction.execute({
      sql: "INSERT INTO catalog_variant (id, product_id, size, color, design, material, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [variant.id, variant.productId, variant.size, variant.color, variant.design, variant.material, now, now],
    });
    return variant;
  });
};

export const addPresentation = async (
  client: CatalogClient,
  input: AddPresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(AddPresentationSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const variant = await transaction.execute({
      sql: "SELECT v.id, v.archived_at, product.archived_at AS product_archived_at FROM catalog_variant AS v JOIN catalog_product AS product ON product.id = v.product_id WHERE v.id = ?",
      args: [data.variantId],
    });
    const variantRow = variant.rows[0];
    if (!variantRow) throw new CatalogError("VARIANT_NOT_FOUND");
    if (
      nullableNumber(variantRow.archived_at) !== null ||
      nullableNumber(variantRow.product_archived_at) !== null
    ) {
      throw new CatalogError("VARIANT_ARCHIVED");
    }
    const presentation: AdministrationPresentationView = {
      id,
      variantId: data.variantId,
      packagingType: data.packagingType,
      unitsPerPresentation: data.unitsPerPresentation,
      soldOnlyComplete: data.soldOnlyComplete,
      sellingPriceCentavos: null,
      costCentavos: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await transaction.execute({
      sql: "INSERT INTO catalog_presentation (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)",
      args: [
        presentation.id,
        presentation.variantId,
        presentation.packagingType,
        presentation.unitsPerPresentation,
        presentation.soldOnlyComplete ? 1 : 0,
        now,
        now,
      ],
    });
    return presentation;
  });
};

const readPresentationForState = async (
  transaction: Transaction,
  presentationId: string,
): Promise<{ presentation: AdministrationPresentationView; ancestorArchived: boolean }> => {
  const result = await transaction.execute({
    sql: `SELECT ${ADMINISTRATION_PRESENTATION_COLUMNS}, v.archived_at AS variant_archived_at, product.archived_at AS product_archived_at FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id JOIN catalog_product AS product ON product.id = v.product_id WHERE p.id = ?`,
    args: [presentationId],
  });
  const row = result.rows[0];
  if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
  return {
    presentation: readPresentation(row),
    ancestorArchived:
      nullableNumber(row.variant_archived_at) !== null ||
      nullableNumber(row.product_archived_at) !== null,
  };
};

export const updatePresentationPrices = async (
  client: CatalogClient,
  input: UpdatePresentationPricesInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(UpdatePresentationPricesSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const { presentation: existing, ancestorArchived } = await readPresentationForState(
      transaction,
      data.presentationId,
    );
    if (existing.archivedAt !== null || ancestorArchived) {
      throw new CatalogError("PRESENTATION_ARCHIVED");
    }
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const sellingPriceCentavos = data.sellingPriceCentavos ?? existing.sellingPriceCentavos;
    const costCentavos = data.costCentavos ?? existing.costCentavos;
    const update = await transaction.execute({
      sql: "UPDATE catalog_presentation SET selling_price_centavos = ?, cost_centavos = ?, updated_at = ? WHERE id = ?",
      args: [sellingPriceCentavos, costCentavos, updatedAt, data.presentationId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, sellingPriceCentavos, costCentavos, updatedAt };
  });
};

export const updateProduct = async (
  client: CatalogClient,
  input: UpdateProductInput,
): Promise<ProductView> => {
  const data = parseInput(UpdateProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${PRODUCT_COLUMNS} FROM catalog_product WHERE id = ?`,
      args: [data.productId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_product SET name = ?, updated_at = ? WHERE id = ?",
      args: [data.name, updatedAt, data.productId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, name: data.name, updatedAt };
  });
};

export const updateVariant = async (
  client: CatalogClient,
  input: UpdateVariantInput,
): Promise<VariantView> => {
  const data = parseInput(UpdateVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: "SELECT v.id, v.product_id, v.size, v.color, v.design, v.material, v.archived_at, v.created_at, v.updated_at, product.archived_at AS product_archived_at FROM catalog_variant AS v JOIN catalog_product AS product ON product.id = v.product_id WHERE v.id = ?",
      args: [data.variantId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (
      existing.archivedAt !== null ||
      nullableNumber(row.product_archived_at) !== null
    ) {
      throw new CatalogError("VARIANT_ARCHIVED");
    }
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const updated: VariantView = {
      ...existing,
      size: data.size !== undefined ? data.size : existing.size,
      color: data.color !== undefined ? data.color : existing.color,
      design: data.design !== undefined ? data.design : existing.design,
      material: data.material !== undefined ? data.material : existing.material,
      updatedAt,
    };
    const update = await transaction.execute({
      sql: "UPDATE catalog_variant SET size = ?, color = ?, design = ?, material = ?, updated_at = ? WHERE id = ?",
      args: [
        updated.size,
        updated.color,
        updated.design,
        updated.material,
        updated.updatedAt,
        updated.id,
      ],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const updatePresentation = async (
  client: CatalogClient,
  input: UpdatePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(UpdatePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const { presentation: existing, ancestorArchived } = await readPresentationForState(
      transaction,
      data.presentationId,
    );
    if (existing.archivedAt !== null || ancestorArchived) {
      throw new CatalogError("PRESENTATION_ARCHIVED");
    }
    const packagingType = data.packagingType ?? existing.packagingType;
    const unitsPerPresentation =
      data.unitsPerPresentation ?? existing.unitsPerPresentation;
    const soldOnlyComplete = data.soldOnlyComplete ?? existing.soldOnlyComplete;
    const changesPackaging =
      packagingType !== existing.packagingType ||
      unitsPerPresentation !== existing.unitsPerPresentation;
    if (changesPackaging) {
      const movements = await transaction.execute({
        sql: "SELECT id FROM inventory_stock_movement WHERE presentation_id = ? LIMIT 1",
        args: [data.presentationId],
      });
      if (movements.rows.length > 0) {
        throw new CatalogError("PRESENTATION_HAS_STOCK_MOVEMENTS");
      }
    }
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_presentation SET packaging_type = ?, units_per_presentation = ?, sold_only_complete = ?, updated_at = ? WHERE id = ?",
      args: [
        packagingType,
        unitsPerPresentation,
        soldOnlyComplete ? 1 : 0,
        updatedAt,
        data.presentationId,
      ],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, packagingType, unitsPerPresentation, soldOnlyComplete, updatedAt };
  });
};

export const archiveProduct = async (
  client: CatalogClient,
  input: ArchiveProductInput,
): Promise<ProductView> => {
  const data = parseInput(ArchiveProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${PRODUCT_COLUMNS} FROM catalog_product WHERE id = ?`,
      args: [data.productId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: ProductView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction.execute({
      sql: "UPDATE catalog_product SET archived_at = ?, updated_at = ? WHERE id = ?",
      args: [archived.archivedAt, archived.updatedAt, archived.id],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveProduct = async (
  client: CatalogClient,
  input: UnarchiveProductInput,
): Promise<ProductView> => {
  const data = parseInput(ArchiveProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${PRODUCT_COLUMNS} FROM catalog_product WHERE id = ?`,
      args: [data.productId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_product SET archived_at = NULL, updated_at = ? WHERE id = ?",
      args: [updatedAt, data.productId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const archiveVariant = async (
  client: CatalogClient,
  input: ArchiveVariantInput,
): Promise<VariantView> => {
  const data = parseInput(ArchiveVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${VARIANT_COLUMNS} FROM catalog_variant WHERE id = ?`,
      args: [data.variantId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: VariantView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction.execute({
      sql: "UPDATE catalog_variant SET archived_at = ?, updated_at = ? WHERE id = ?",
      args: [archived.archivedAt, archived.updatedAt, archived.id],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveVariant = async (
  client: CatalogClient,
  input: UnarchiveVariantInput,
): Promise<VariantView> => {
  const data = parseInput(ArchiveVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${VARIANT_COLUMNS} FROM catalog_variant WHERE id = ?`,
      args: [data.variantId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_variant SET archived_at = NULL, updated_at = ? WHERE id = ?",
      args: [updatedAt, data.variantId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const archivePresentation = async (
  client: CatalogClient,
  input: ArchivePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(ArchivePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${ADMINISTRATION_PRESENTATION_COLUMNS} FROM catalog_presentation AS p WHERE p.id = ?`,
      args: [data.presentationId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const existing = readPresentation(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: AdministrationPresentationView = {
      ...existing,
      archivedAt: updatedAt,
      updatedAt,
    };
    const update = await transaction.execute({
      sql: "UPDATE catalog_presentation SET archived_at = ?, updated_at = ? WHERE id = ?",
      args: [archived.archivedAt, archived.updatedAt, archived.id],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchivePresentation = async (
  client: CatalogClient,
  input: UnarchivePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(ArchivePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: `SELECT ${ADMINISTRATION_PRESENTATION_COLUMNS} FROM catalog_presentation AS p WHERE p.id = ?`,
      args: [data.presentationId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const existing = readPresentation(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_presentation SET archived_at = NULL, updated_at = ? WHERE id = ?",
      args: [updatedAt, data.presentationId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const listCatalogForSales = (
  client: CatalogClient,
  input?: ListCatalogInput,
): Promise<ProductFor<"sales">[]> => loadCatalogListing(client, "sales", input);

export const listCatalogForAdministration = (
  client: CatalogClient,
  input?: ListCatalogInput,
): Promise<ProductFor<"administration">[]> => loadCatalogListing(client, "administration", input);

export const getProductForSales = async (
  client: CatalogClient,
  productId: string,
): Promise<ProductFor<"sales"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalogDetail(client, "sales", id);
  return product ?? null;
};

export const getProductForAdministration = async (
  client: CatalogClient,
  productId: string,
): Promise<ProductFor<"administration"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalogDetail(client, "administration", id);
  return product ?? null;
};
