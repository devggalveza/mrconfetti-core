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
  "PRESENTATION_HAS_STOCK_MOVEMENTS", "FOREIGN_KEYS_DISABLED", "CONCURRENCY_CONFLICT",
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

export type CreateProductInput = z.infer<typeof CreateProductSchema>;
export type AddVariantInput = z.infer<typeof AddVariantSchema>;
export type AddPresentationInput = z.infer<typeof AddPresentationSchema>;
export type UpdatePresentationPricesInput = z.infer<typeof UpdatePresentationPricesSchema>;
export type UpdateProductInput = z.infer<typeof UpdateProductSchema>;
export type UpdateVariantInput = z.infer<typeof UpdateVariantSchema>;
export type UpdatePresentationInput = z.infer<typeof UpdatePresentationSchema>;

export interface ProductView { id: string; name: string; createdAt: number; updatedAt: number; }
export interface VariantView {
  id: string; productId: string; size: string | null; color: string | null;
  design: string | null; material: string | null; createdAt: number; updatedAt: number;
}
export interface SalesPresentationView {
  id: string; variantId: string; packagingType: CatalogPackagingType; unitsPerPresentation: number;
  soldOnlyComplete: boolean; sellingPriceCentavos: number | null; createdAt: number; updatedAt: number;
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

const readPresentation = (row: Row): AdministrationPresentationView => ({
  id: String(row.id),
  variantId: String(row.variant_id),
  packagingType: String(row.packaging_type) as CatalogPackagingType,
  unitsPerPresentation: Number(row.units_per_presentation),
  soldOnlyComplete: Number(row.sold_only_complete) === 1,
  sellingPriceCentavos: nullableNumber(row.selling_price_centavos),
  costCentavos: nullableNumber(row.cost_centavos),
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
  createdAt: presentation.createdAt,
  updatedAt: presentation.updatedAt,
});

const ensureReadable = (client: CatalogClient): void => {
  if (client.protocol !== "file") throw new CatalogError("INVALID_DATABASE_PATH");
};

const loadCatalog = async <P extends CatalogProjection>(
  client: CatalogClient,
  projection: P,
  productId?: string,
): Promise<ProductFor<P>[]> => {
  ensureReadable(client);
  try {
    const args = productId ? [productId] : [];
    const productRows = await client.execute({
      sql: productId
        ? "SELECT id, name, created_at, updated_at FROM catalog_product WHERE id = ? ORDER BY created_at, id"
        : "SELECT id, name, created_at, updated_at FROM catalog_product ORDER BY created_at, id",
      args,
    });
    const variantRows = await client.execute({
      sql: productId
        ? "SELECT id, product_id, size, color, design, material, created_at, updated_at FROM catalog_variant WHERE product_id = ? ORDER BY created_at, id"
        : "SELECT id, product_id, size, color, design, material, created_at, updated_at FROM catalog_variant ORDER BY created_at, id",
      args,
    });
    const presentationColumns = projection === "administration"
      ? "p.id, p.variant_id, p.packaging_type, p.units_per_presentation, p.sold_only_complete, p.selling_price_centavos, p.cost_centavos, p.created_at, p.updated_at"
      : "p.id, p.variant_id, p.packaging_type, p.units_per_presentation, p.sold_only_complete, p.selling_price_centavos, p.created_at, p.updated_at";
    const presentationRows = await client.execute({
      sql: `SELECT ${presentationColumns} FROM catalog_presentation AS p JOIN catalog_variant AS v ON v.id = p.variant_id ${productId ? "WHERE v.product_id = ?" : ""} ORDER BY p.created_at, p.id`,
      args,
    });
    const presentationsByVariant = new Map<string, SalesPresentationView[]>();
    for (const row of presentationRows.rows) {
      const full = readPresentation(row);
      const presentation = projection === "administration" ? full : withoutCost(full);
      const list = presentationsByVariant.get(full.variantId) ?? [];
      list.push(presentation);
      presentationsByVariant.set(full.variantId, list);
    }
    const variantsByProduct = new Map<string, VariantView[]>();
    for (const row of variantRows.rows) {
      const variant: VariantView = {
        id: String(row.id),
        productId: String(row.product_id),
        size: row.size === null ? null : String(row.size),
        color: row.color === null ? null : String(row.color),
        design: row.design === null ? null : String(row.design),
        material: row.material === null ? null : String(row.material),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      };
      const list = variantsByProduct.get(variant.productId) ?? [];
      list.push(variant);
      variantsByProduct.set(variant.productId, list);
    }
    const products = productRows.rows.map((row) => {
      const id = String(row.id);
      return {
        id,
        name: String(row.name),
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
        variants: (variantsByProduct.get(id) ?? []).map((variant) => ({
          ...variant,
          presentations: presentationsByVariant.get(variant.id) ?? [],
        })),
      };
    });
    return products as ProductFor<P>[];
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
    return { id, name: data.name, createdAt: now, updatedAt: now };
  });
};

export const addVariant = async (client: CatalogClient, input: AddVariantInput): Promise<VariantView> => {
  const data = parseInput(AddVariantSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const product = await transaction.execute({
      sql: "SELECT id FROM catalog_product WHERE id = ?",
      args: [data.productId],
    });
    if (product.rows.length === 0) throw new CatalogError("PRODUCT_NOT_FOUND");
    const variant: VariantView = {
      id,
      productId: data.productId,
      size: data.size ?? null,
      color: data.color ?? null,
      design: data.design ?? null,
      material: data.material ?? null,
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
      sql: "SELECT id FROM catalog_variant WHERE id = ?",
      args: [data.variantId],
    });
    if (variant.rows.length === 0) throw new CatalogError("VARIANT_NOT_FOUND");
    const presentation: AdministrationPresentationView = {
      id,
      variantId: data.variantId,
      packagingType: data.packagingType,
      unitsPerPresentation: data.unitsPerPresentation,
      soldOnlyComplete: data.soldOnlyComplete,
      sellingPriceCentavos: null,
      costCentavos: null,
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

export const updatePresentationPrices = async (
  client: CatalogClient,
  input: UpdatePresentationPricesInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(UpdatePresentationPricesSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(client, async (transaction) => {
    const result = await transaction.execute({
      sql: "SELECT id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at FROM catalog_presentation WHERE id = ?",
      args: [data.presentationId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const updatedAt = Math.max(requestedNow, Number(row.updated_at) + 1);
    const sellingPriceCentavos = data.sellingPriceCentavos ?? nullableNumber(row.selling_price_centavos);
    const costCentavos = data.costCentavos ?? nullableNumber(row.cost_centavos);
    const update = await transaction.execute({
      sql: "UPDATE catalog_presentation SET selling_price_centavos = ?, cost_centavos = ?, updated_at = ? WHERE id = ?",
      args: [sellingPriceCentavos, costCentavos, updatedAt, data.presentationId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...readPresentation(row), sellingPriceCentavos, costCentavos, updatedAt };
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
      sql: "SELECT id, name, created_at, updated_at FROM catalog_product WHERE id = ?",
      args: [data.productId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const updatedAt = Math.max(requestedNow, Number(row.updated_at) + 1);
    const update = await transaction.execute({
      sql: "UPDATE catalog_product SET name = ?, updated_at = ? WHERE id = ?",
      args: [data.name, updatedAt, data.productId],
    });
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return {
      id: String(row.id),
      name: data.name,
      createdAt: Number(row.created_at),
      updatedAt,
    };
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
      sql: "SELECT id, product_id, size, color, design, material, created_at, updated_at FROM catalog_variant WHERE id = ?",
      args: [data.variantId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing: VariantView = {
      id: String(row.id),
      productId: String(row.product_id),
      size: row.size === null ? null : String(row.size),
      color: row.color === null ? null : String(row.color),
      design: row.design === null ? null : String(row.design),
      material: row.material === null ? null : String(row.material),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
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
    const result = await transaction.execute({
      sql: "SELECT id, variant_id, packaging_type, units_per_presentation, sold_only_complete, selling_price_centavos, cost_centavos, created_at, updated_at FROM catalog_presentation WHERE id = ?",
      args: [data.presentationId],
    });
    const row = result.rows[0];
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const existing = readPresentation(row);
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

export const listCatalogForSales = (client: CatalogClient): Promise<ProductFor<"sales">[]> =>
  loadCatalog(client, "sales");

export const listCatalogForAdministration = (
  client: CatalogClient,
): Promise<ProductFor<"administration">[]> => loadCatalog(client, "administration");

export const getProductForSales = async (
  client: CatalogClient,
  productId: string,
): Promise<ProductFor<"sales"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalog(client, "sales", id);
  return product ?? null;
};

export const getProductForAdministration = async (
  client: CatalogClient,
  productId: string,
): Promise<ProductFor<"administration"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalog(client, "administration", id);
  return product ?? null;
};
