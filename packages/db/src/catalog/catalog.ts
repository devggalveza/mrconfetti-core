import { randomUUID } from "node:crypto";

import { and, asc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import { CentavosSchema, OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import {
  databaseErrorText,
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import { inventoryStockMovement } from "../inventory/schema";
import { matchesSearchWords, parseSearchWords } from "../search";
import { catalogPresentation, catalogProduct, catalogVariant } from "./schema";

export const CATALOG_PACKAGING_TYPES = ["closed_packaging", "loose_units"] as const;
export type CatalogPackagingType = (typeof CATALOG_PACKAGING_TYPES)[number];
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
const VariantAttributesSchema = z.object({
  size: AttributeSchema,
  color: AttributeSchema,
  design: AttributeSchema,
  material: AttributeSchema,
});
const CreateProductSchema = z.object({
  name: z.string().trim().min(1),
  variants: z.array(VariantAttributesSchema).optional(),
  now: TimestampSchema.optional(),
});
const AddVariantSchema = z.object({
  productId: OpaqueIdSchema,
  ...VariantAttributesSchema.shape,
  now: TimestampSchema.optional(),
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
export interface ProductWithVariantsView extends ProductView {
  variants: VariantView[];
}

type ProductRow = typeof catalogProduct.$inferSelect;
type VariantRow = typeof catalogVariant.$inferSelect;
type AdministrationPresentationRow = typeof catalogPresentation.$inferSelect;
type SalesPresentationRow = Omit<AdministrationPresentationRow, "costCentavos">;

const salesPresentationSelection = {
  id: catalogPresentation.id,
  variantId: catalogPresentation.variantId,
  packagingType: catalogPresentation.packagingType,
  unitsPerPresentation: catalogPresentation.unitsPerPresentation,
  soldOnlyComplete: catalogPresentation.soldOnlyComplete,
  sellingPriceCentavos: catalogPresentation.sellingPriceCentavos,
  createdAt: catalogPresentation.createdAt,
  updatedAt: catalogPresentation.updatedAt,
  archivedAt: catalogPresentation.archivedAt,
};

const administrationPresentationSelection = {
  id: catalogPresentation.id,
  variantId: catalogPresentation.variantId,
  packagingType: catalogPresentation.packagingType,
  unitsPerPresentation: catalogPresentation.unitsPerPresentation,
  soldOnlyComplete: catalogPresentation.soldOnlyComplete,
  sellingPriceCentavos: catalogPresentation.sellingPriceCentavos,
  costCentavos: catalogPresentation.costCentavos,
  createdAt: catalogPresentation.createdAt,
  updatedAt: catalogPresentation.updatedAt,
  archivedAt: catalogPresentation.archivedAt,
};

const parseInput = <S extends z.ZodType>(schema: S, input: unknown): z.infer<S> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new CatalogError("INVALID_INPUT");
  return result.data;
};

const mapError = (error: unknown): CatalogError => {
  if (isCatalogError(error)) return error;
  if (isDatabaseConcurrencyConflict(error)) return new CatalogError("CONCURRENCY_CONFLICT");
  const text = databaseErrorText(error);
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

const withCatalogWriteTransaction = <
  TSchema extends Record<string, unknown>,
  TResult,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<TResult>,
): Promise<TResult> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new CatalogError(code),
      mapError,
    },
    work,
  );

const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new CatalogError(code));
};

const readProduct = (row: ProductRow): ProductView => ({
  id: row.id,
  name: row.name,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const readVariant = (row: VariantRow): VariantView => ({
  id: row.id,
  productId: row.productId,
  size: row.size,
  color: row.color,
  design: row.design,
  material: row.material,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const insertVariant = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  productId: string,
  attributes: z.infer<typeof VariantAttributesSchema>,
  now: number,
): Promise<VariantView> => {
  const variant: VariantView = {
    id: randomUUID(),
    productId,
    size: attributes.size ?? null,
    color: attributes.color ?? null,
    design: attributes.design ?? null,
    material: attributes.material ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await transaction.insert(catalogVariant).values({
    id: variant.id,
    productId: variant.productId,
    size: variant.size,
    color: variant.color,
    design: variant.design,
    material: variant.material,
    archivedAt: null,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  });
  return variant;
};

const readSalesPresentation = (row: SalesPresentationRow): SalesPresentationView => ({
  id: row.id,
  variantId: row.variantId,
  packagingType: row.packagingType as CatalogPackagingType,
  unitsPerPresentation: row.unitsPerPresentation,
  soldOnlyComplete: row.soldOnlyComplete,
  sellingPriceCentavos: row.sellingPriceCentavos,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const readAdministrationPresentation = (
  row: AdministrationPresentationRow,
): AdministrationPresentationView => ({
  id: row.id,
  variantId: row.variantId,
  packagingType: row.packagingType as CatalogPackagingType,
  unitsPerPresentation: row.unitsPerPresentation,
  soldOnlyComplete: row.soldOnlyComplete,
  sellingPriceCentavos: row.sellingPriceCentavos,
  costCentavos: row.costCentavos,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const assembleCatalog = <P extends CatalogProjection>(
  productRows: ProductRow[],
  variantRows: VariantRow[],
  presentationRows: SalesPresentationRow[],
  projection: P,
): ProductFor<P>[] => {
  const presentationsByVariant = new Map<string, SalesPresentationView[]>();
  for (const row of presentationRows) {
    const presentation = projection === "administration"
      ? readAdministrationPresentation(row as AdministrationPresentationRow)
      : readSalesPresentation(row);
    const list = presentationsByVariant.get(row.variantId) ?? [];
    list.push(presentation);
    presentationsByVariant.set(row.variantId, list);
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

const loadCatalogDetail = async <
  P extends CatalogProjection,
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  projection: P,
  productId: string,
): Promise<ProductFor<P>[]> => {
  ensureReadable(db);
  try {
    const productRows = await db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, productId))
      .orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
    const variantRows = await db
      .select()
      .from(catalogVariant)
      .where(eq(catalogVariant.productId, productId))
      .orderBy(asc(catalogVariant.createdAt), asc(catalogVariant.id));
    const presentationColumns = projection === "administration"
      ? administrationPresentationSelection
      : salesPresentationSelection;
    const presentationRows = await db
      .select(presentationColumns)
      .from(catalogPresentation)
      .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
      .where(eq(catalogVariant.productId, productId))
      .orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id));
    return assembleCatalog(
      productRows,
      variantRows,
      presentationRows,
      projection,
    );
  } catch (error) {
    throw mapError(error);
  }
};

const buildPageSelection = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  conditions: SQL[],
  limit: number | undefined,
) => {
  const query = db.select({ id: catalogProduct.id }).from(catalogProduct);
  if (conditions.length > 0) query.where(and(...conditions));
  query.orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
  if (limit !== undefined) query.limit(limit);
  return query;
};

const readListingPage = async <
  P extends CatalogProjection,
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  projection: P,
  includeArchived: boolean,
  conditions: SQL[],
  limit: number | undefined,
): Promise<ProductFor<P>[]> => {
  const productQuery = db.select().from(catalogProduct);
  if (conditions.length > 0) productQuery.where(and(...conditions));
  productQuery.orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
  if (limit !== undefined) productQuery.limit(limit);

  const variantConditions: SQL[] = [
    inArray(catalogVariant.productId, buildPageSelection(db, conditions, limit)),
  ];
  if (!includeArchived) variantConditions.push(isNull(catalogVariant.archivedAt));
  const variantQuery = db.select().from(catalogVariant);
  variantQuery.where(and(...variantConditions));
  variantQuery.orderBy(asc(catalogVariant.createdAt), asc(catalogVariant.id));

  const presentationConditions: SQL[] = [
    inArray(catalogVariant.productId, buildPageSelection(db, conditions, limit)),
  ];
  if (!includeArchived) {
    presentationConditions.push(isNull(catalogPresentation.archivedAt));
    presentationConditions.push(isNull(catalogVariant.archivedAt));
  }
  const presentationColumns = projection === "administration"
    ? administrationPresentationSelection
    : salesPresentationSelection;
  const presentationQuery = db
    .select(presentationColumns)
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId));
  presentationQuery.where(and(...presentationConditions));
  presentationQuery.orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id));

  const [productRows, variantRows, presentationRows] = await db.batch([
    productQuery,
    variantQuery,
    presentationQuery,
  ]);
  return assembleCatalog(productRows, variantRows, presentationRows, projection);
};

const loadCatalogListing = async <
  P extends CatalogProjection,
  TSchema extends Record<string, unknown>,
>(
  db: Database<TSchema>,
  projection: P,
  input?: ListCatalogInput,
): Promise<ProductFor<P>[]> => {
  const data = parseInput(ListCatalogSchema, input);
  const query = data?.query !== undefined && data.query.length > 0 ? data.query : undefined;
  const includeArchived = data?.includeArchived ?? false;
  const limit = data?.limit;
  const after = data?.after;
  ensureReadable(db);
  try {
    let anchor: { createdAt: number; id: string } | null = null;
    if (after !== undefined) {
      const [anchorRow] = await db
        .select({ id: catalogProduct.id, createdAt: catalogProduct.createdAt })
        .from(catalogProduct)
        .where(eq(catalogProduct.id, after));
      if (!anchorRow) throw new CatalogError("INVALID_INPUT");
      anchor = { createdAt: anchorRow.createdAt.getTime(), id: anchorRow.id };
    }
    const conditions: SQL[] = [];
    if (!includeArchived) conditions.push(isNull(catalogProduct.archivedAt));
    if (anchor !== null) {
      const anchorDate = new Date(anchor.createdAt);
      const anchorCondition = or(
        gt(catalogProduct.createdAt, anchorDate),
        and(
          eq(catalogProduct.createdAt, anchorDate),
          gt(catalogProduct.id, anchor.id),
        ),
      );
      if (anchorCondition !== undefined) conditions.push(anchorCondition);
    }
    if (query === undefined) {
      return readListingPage(db, projection, includeArchived, conditions, limit);
    }
    const searchWords = parseSearchWords(query);
    const variantJoin = includeArchived
      ? eq(catalogVariant.productId, catalogProduct.id)
      : and(eq(catalogVariant.productId, catalogProduct.id), isNull(catalogVariant.archivedAt));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidatesQuery = db
        .select({
          id: catalogProduct.id,
          name: catalogProduct.name,
          variant: {
            size: catalogVariant.size,
            color: catalogVariant.color,
            design: catalogVariant.design,
            material: catalogVariant.material,
          },
        })
        .from(catalogProduct)
        .leftJoin(catalogVariant, variantJoin);
      if (conditions.length > 0) candidatesQuery.where(and(...conditions));
      candidatesQuery.orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
      const candidates = await candidatesQuery;
      const matchingIds = [
        ...new Set(
          candidates
            .filter((row) => matchesSearchWords(row.name, row.variant, searchWords))
            .map((row) => row.id),
        ),
      ];
      const pageIds = limit === undefined ? matchingIds : matchingIds.slice(0, limit);
      if (pageIds.length === 0) return assembleCatalog([], [], [], projection);
      const pageConditions: SQL[] = [
        sql`${catalogProduct.id} in (select value from json_each(${JSON.stringify(pageIds)}))`,
      ];
      if (!includeArchived) pageConditions.push(isNull(catalogProduct.archivedAt));
      const page = await readListingPage(
        db,
        projection,
        includeArchived,
        pageConditions,
        undefined,
      );
      const stable =
        page.length === pageIds.length &&
        page.every(
          (product) =>
            matchesSearchWords(product.name, null, searchWords) ||
            product.variants.some((variant) =>
              matchesSearchWords(product.name, variant, searchWords),
            ),
        );
      if (stable) return page;
      if (attempt < 2) continue;
      throw new CatalogError("CONCURRENCY_CONFLICT");
    }
    return [];
  } catch (error) {
    throw mapError(error);
  }
};

export const createProduct = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: CreateProductInput,
): Promise<ProductView | ProductWithVariantsView> => {
  const data = parseInput(CreateProductSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const product: ProductView = {
      id,
      name: data.name,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await transaction.insert(catalogProduct).values({
      id: product.id,
      name: product.name,
      archivedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    if (data.variants === undefined) return product;
    const variants: VariantView[] = [];
    for (const attributes of data.variants) {
      variants.push(await insertVariant(transaction, id, attributes, now));
    }
    return { ...product, variants };
  });
};

export const addVariant = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: AddVariantInput,
): Promise<VariantView> => {
  const data = parseInput(AddVariantSchema, input);
  const now = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [productRow] = await transaction
      .select({ id: catalogProduct.id, archivedAt: catalogProduct.archivedAt })
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!productRow) throw new CatalogError("PRODUCT_NOT_FOUND");
    if (productRow.archivedAt !== null) {
      throw new CatalogError("PRODUCT_ARCHIVED");
    }
    return insertVariant(transaction, data.productId, data, now);
  });
};

export const addPresentation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: AddPresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(AddPresentationSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [variantRow] = await transaction
      .select({
        id: catalogVariant.id,
        archivedAt: catalogVariant.archivedAt,
        productArchivedAt: catalogProduct.archivedAt,
      })
      .from(catalogVariant)
      .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
      .where(eq(catalogVariant.id, data.variantId));
    if (!variantRow) throw new CatalogError("VARIANT_NOT_FOUND");
    if (variantRow.archivedAt !== null || variantRow.productArchivedAt !== null) {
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
    await transaction.insert(catalogPresentation).values({
      id: presentation.id,
      variantId: presentation.variantId,
      packagingType: presentation.packagingType,
      unitsPerPresentation: presentation.unitsPerPresentation,
      soldOnlyComplete: presentation.soldOnlyComplete,
      sellingPriceCentavos: null,
      costCentavos: null,
      archivedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    return presentation;
  });
};

const readPresentationForState = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  presentationId: string,
): Promise<{ presentation: AdministrationPresentationView; ancestorArchived: boolean }> => {
  const [row] = await transaction
    .select({
      ...administrationPresentationSelection,
      variantArchivedAt: catalogVariant.archivedAt,
      productArchivedAt: catalogProduct.archivedAt,
    })
    .from(catalogPresentation)
    .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
    .where(eq(catalogPresentation.id, presentationId));
  if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
  return {
    presentation: readAdministrationPresentation(row),
    ancestorArchived: row.variantArchivedAt !== null || row.productArchivedAt !== null,
  };
};

export const updatePresentationPrices = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdatePresentationPricesInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(UpdatePresentationPricesSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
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
    const update = await transaction
      .update(catalogPresentation)
      .set({
        sellingPriceCentavos,
        costCentavos,
        updatedAt: new Date(updatedAt),
      })
      .where(eq(catalogPresentation.id, data.presentationId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, sellingPriceCentavos, costCentavos, updatedAt };
  });
};

export const updateProduct = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdateProductInput,
): Promise<ProductView> => {
  const data = parseInput(UpdateProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogProduct)
      .set({ name: data.name, updatedAt: new Date(updatedAt) })
      .where(eq(catalogProduct.id, data.productId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, name: data.name, updatedAt };
  });
};

export const updateVariant = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdateVariantInput,
): Promise<VariantView> => {
  const data = parseInput(UpdateVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select({
        id: catalogVariant.id,
        productId: catalogVariant.productId,
        size: catalogVariant.size,
        color: catalogVariant.color,
        design: catalogVariant.design,
        material: catalogVariant.material,
        archivedAt: catalogVariant.archivedAt,
        createdAt: catalogVariant.createdAt,
        updatedAt: catalogVariant.updatedAt,
        productArchivedAt: catalogProduct.archivedAt,
      })
      .from(catalogVariant)
      .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
      .where(eq(catalogVariant.id, data.variantId));
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (existing.archivedAt !== null || row.productArchivedAt !== null) {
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
    const update = await transaction
      .update(catalogVariant)
      .set({
        size: updated.size,
        color: updated.color,
        design: updated.design,
        material: updated.material,
        updatedAt: new Date(updated.updatedAt),
      })
      .where(eq(catalogVariant.id, updated.id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return updated;
  });
};

export const updatePresentation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UpdatePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(UpdatePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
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
      const [movement] = await transaction
        .select({ id: inventoryStockMovement.id })
        .from(inventoryStockMovement)
        .where(eq(inventoryStockMovement.presentationId, data.presentationId))
        .limit(1);
      if (movement !== undefined) {
        throw new CatalogError("PRESENTATION_HAS_STOCK_MOVEMENTS");
      }
    }
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogPresentation)
      .set({
        packagingType,
        unitsPerPresentation,
        soldOnlyComplete,
        updatedAt: new Date(updatedAt),
      })
      .where(eq(catalogPresentation.id, data.presentationId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, packagingType, unitsPerPresentation, soldOnlyComplete, updatedAt };
  });
};

export const archiveProduct = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: ArchiveProductInput,
): Promise<ProductView> => {
  const data = parseInput(ArchiveProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: ProductView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction
      .update(catalogProduct)
      .set({
        archivedAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
      })
      .where(eq(catalogProduct.id, archived.id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveProduct = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UnarchiveProductInput,
): Promise<ProductView> => {
  const data = parseInput(ArchiveProductSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!row) throw new CatalogError("PRODUCT_NOT_FOUND");
    const existing = readProduct(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogProduct)
      .set({ archivedAt: null, updatedAt: new Date(updatedAt) })
      .where(eq(catalogProduct.id, data.productId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const archiveVariant = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: ArchiveVariantInput,
): Promise<VariantView> => {
  const data = parseInput(ArchiveVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogVariant)
      .where(eq(catalogVariant.id, data.variantId));
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: VariantView = { ...existing, archivedAt: updatedAt, updatedAt };
    const update = await transaction
      .update(catalogVariant)
      .set({
        archivedAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
      })
      .where(eq(catalogVariant.id, archived.id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchiveVariant = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UnarchiveVariantInput,
): Promise<VariantView> => {
  const data = parseInput(ArchiveVariantSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogVariant)
      .where(eq(catalogVariant.id, data.variantId));
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariant(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogVariant)
      .set({ archivedAt: null, updatedAt: new Date(updatedAt) })
      .where(eq(catalogVariant.id, data.variantId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const archivePresentation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: ArchivePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(ArchivePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select(administrationPresentationSelection)
      .from(catalogPresentation)
      .where(eq(catalogPresentation.id, data.presentationId));
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const existing = readAdministrationPresentation(row);
    if (existing.archivedAt !== null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const archived: AdministrationPresentationView = {
      ...existing,
      archivedAt: updatedAt,
      updatedAt,
    };
    const update = await transaction
      .update(catalogPresentation)
      .set({
        archivedAt: new Date(updatedAt),
        updatedAt: new Date(updatedAt),
      })
      .where(eq(catalogPresentation.id, archived.id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return archived;
  });
};

export const unarchivePresentation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: UnarchivePresentationInput,
): Promise<AdministrationPresentationView> => {
  const data = parseInput(ArchivePresentationSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select(administrationPresentationSelection)
      .from(catalogPresentation)
      .where(eq(catalogPresentation.id, data.presentationId));
    if (!row) throw new CatalogError("PRESENTATION_NOT_FOUND");
    const existing = readAdministrationPresentation(row);
    if (existing.archivedAt === null) return existing;
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogPresentation)
      .set({ archivedAt: null, updatedAt: new Date(updatedAt) })
      .where(eq(catalogPresentation.id, data.presentationId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { ...existing, archivedAt: null, updatedAt };
  });
};

export const listCatalogForSales = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListCatalogInput,
): Promise<ProductFor<"sales">[]> => loadCatalogListing(db, "sales", input);

export const listCatalogForAdministration = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListCatalogInput,
): Promise<ProductFor<"administration">[]> => loadCatalogListing(db, "administration", input);

export const getProductForSales = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  productId: string,
): Promise<ProductFor<"sales"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalogDetail(db, "sales", id);
  return product ?? null;
};

export const getProductForAdministration = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  productId: string,
): Promise<ProductFor<"administration"> | null> => {
  const id = parseInput(OpaqueIdSchema, productId);
  const [product] = await loadCatalogDetail(db, "administration", id);
  return product ?? null;
};
