import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";

import { CentavosSchema, OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import type { Database, DatabaseTransaction } from "../database";
import { inventoryStockMovement } from "../inventory/schema";
import { foldSearchText, matchesSearchWords, parseSearchWords } from "../search";
import type { CatalogCategoryRefView, CatalogTagRefView } from "./classification";
import {
  CatalogError,
  ensureReadable,
  mapError,
  parseInput,
  withCatalogWriteTransaction,
} from "./core";
import {
  catalogCategory,
  catalogPresentation,
  catalogProduct,
  catalogProductTag,
  catalogTag,
  catalogVariant,
  catalogVariantAttribute,
  catalogVariantAttributeValue,
} from "./schema";

export {
  CATALOG_ERROR_CODES,
  CatalogError,
  isCatalogError,
} from "./core";
export type { CatalogErrorCode } from "./core";

export const CATALOG_PACKAGING_TYPES = ["closed_packaging", "loose_units"] as const;
export type CatalogPackagingType = (typeof CATALOG_PACKAGING_TYPES)[number];
export type CatalogProjection = "sales" | "administration";

const NonNegativeCentavosSchema = CentavosSchema.min(0);
const TimestampSchema = UtcEpochMsSchema.min(0);
const AttributeNameSchema = z.string().trim().min(1);
const AttributeValueSchema = z.string().trim().min(1);
const CreateProductAttributeSchema = z.object({ name: AttributeNameSchema });
const CreateProductVariantAttributeSchema = z.object({
  attributeName: AttributeNameSchema,
  value: AttributeValueSchema,
});
const CreateProductVariantSchema = z.object({
  attributes: z.array(CreateProductVariantAttributeSchema).optional(),
});
const uniqueIds = (items: readonly string[]): boolean => new Set(items).size === items.length;
const CreateProductSchema = z.object({
  name: z.string().trim().min(1),
  variantAttributes: z.array(CreateProductAttributeSchema).optional(),
  variants: z.array(CreateProductVariantSchema).optional(),
  categoryId: OpaqueIdSchema.nullable().optional(),
  tagIds: z.array(OpaqueIdSchema).refine(uniqueIds).optional(),
  now: TimestampSchema.optional(),
});
const uniqueAttributeIds = (items: ReadonlyArray<{ attributeId: string }>): boolean =>
  new Set(items.map((item) => item.attributeId)).size === items.length;
const AddVariantSchema = z.object({
  productId: OpaqueIdSchema,
  attributes: z
    .array(z.object({ attributeId: OpaqueIdSchema, value: AttributeValueSchema }))
    .refine(uniqueAttributeIds)
    .optional(),
  now: TimestampSchema.optional(),
});
const AddVariantAttributeSchema = z.object({
  productId: OpaqueIdSchema,
  name: AttributeNameSchema,
  now: TimestampSchema.optional(),
});
const RenameVariantAttributeSchema = z.object({
  productId: OpaqueIdSchema,
  attributeId: OpaqueIdSchema,
  name: AttributeNameSchema,
  now: TimestampSchema.optional(),
});
const DeleteVariantAttributeSchema = z.object({
  productId: OpaqueIdSchema,
  attributeId: OpaqueIdSchema,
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
const UpdateProductSchema = z
  .object({
    productId: OpaqueIdSchema,
    name: z.string().trim().min(1).optional(),
    categoryId: OpaqueIdSchema.nullable().optional(),
    tagIds: z.array(OpaqueIdSchema).refine(uniqueIds).optional(),
    now: TimestampSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.categoryId !== undefined ||
      value.tagIds !== undefined,
  );
const UpdateVariantSchema = z.object({
  variantId: OpaqueIdSchema,
  attributes: z
    .array(z.object({ attributeId: OpaqueIdSchema, value: AttributeValueSchema.nullable() }))
    .min(1)
    .refine(uniqueAttributeIds),
  now: TimestampSchema.optional(),
});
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
    categoryId: OpaqueIdSchema.optional(),
    tagId: OpaqueIdSchema.optional(),
    uncategorized: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional(),
    after: OpaqueIdSchema.optional(),
  })
  .optional();

export type CreateProductInput = z.infer<typeof CreateProductSchema>;
export type AddVariantInput = z.infer<typeof AddVariantSchema>;
export type AddVariantAttributeInput = z.infer<typeof AddVariantAttributeSchema>;
export type RenameVariantAttributeInput = z.infer<typeof RenameVariantAttributeSchema>;
export type DeleteVariantAttributeInput = z.infer<typeof DeleteVariantAttributeSchema>;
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

export interface VariantAttributeView {
  id: string;
  name: string;
}
export interface VariantAttributeValueView {
  attributeId: string;
  name: string;
  value: string;
}
export interface ProductView {
  id: string;
  name: string;
  variantAttributes: VariantAttributeView[];
  category: CatalogCategoryRefView | null;
  tags: CatalogTagRefView[];
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
export interface VariantView {
  id: string;
  productId: string;
  attributes: VariantAttributeValueView[];
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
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

const attributeReadSelection = {
  id: catalogVariantAttribute.id,
  productId: catalogVariantAttribute.productId,
  name: catalogVariantAttribute.name,
  position: catalogVariantAttribute.position,
};

const valueReadSelection = {
  variantId: catalogVariantAttributeValue.variantId,
  attributeId: catalogVariantAttributeValue.attributeId,
  value: catalogVariantAttributeValue.value,
};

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

const normalizeAttributeName = (name: string): string => foldSearchText(name.trim());

const combinationKeyFor = (
  entries: ReadonlyArray<{ attributeId: string; value: string }>,
): string =>
  JSON.stringify(
    [...entries]
      .sort((first, second) =>
        first.attributeId < second.attributeId
          ? -1
          : first.attributeId > second.attributeId
            ? 1
            : 0,
      )
      .map((entry) => [entry.attributeId, entry.value]),
  );

const readProduct = (
  row: ProductRow,
  variantAttributes: VariantAttributeView[],
  category: CatalogCategoryRefView | null,
  tags: CatalogTagRefView[],
): ProductView => ({
  id: row.id,
  name: row.name,
  variantAttributes,
  category,
  tags,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const readVariantBase = (row: VariantRow): Omit<VariantView, "attributes"> => ({
  id: row.id,
  productId: row.productId,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
  createdAt: row.createdAt.getTime(),
  updatedAt: row.updatedAt.getTime(),
});

const loadProductAttributes = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  productId: string,
): Promise<VariantAttributeView[]> =>
  transaction
    .select({ id: catalogVariantAttribute.id, name: catalogVariantAttribute.name })
    .from(catalogVariantAttribute)
    .where(eq(catalogVariantAttribute.productId, productId))
    .orderBy(asc(catalogVariantAttribute.position), asc(catalogVariantAttribute.id));

const parentCategory = alias(catalogCategory, "parent_category");

const categoryRefSelection = {
  productId: catalogProduct.id,
  categoryId: catalogCategory.id,
  categoryName: catalogCategory.name,
  categoryArchivedAt: catalogCategory.archivedAt,
  parentId: parentCategory.id,
  parentName: parentCategory.name,
  parentArchivedAt: parentCategory.archivedAt,
};

interface CategoryRefRow {
  productId: string;
  categoryId: string;
  categoryName: string;
  categoryArchivedAt: Date | null;
  parentId: string | null;
  parentName: string | null;
  parentArchivedAt: Date | null;
}

interface TagRefRow {
  productId: string;
  id: string;
  name: string;
  archivedAt: Date | null;
}

const toCategoryRef = (row: CategoryRefRow): CatalogCategoryRefView => ({
  id: row.categoryId,
  name: row.categoryName,
  archivedAt: row.categoryArchivedAt === null ? null : row.categoryArchivedAt.getTime(),
  parent:
    row.parentId === null || row.parentName === null
      ? null
      : {
          id: row.parentId,
          name: row.parentName,
          archivedAt:
            row.parentArchivedAt === null ? null : row.parentArchivedAt.getTime(),
        },
});

const toTagRef = (row: Pick<TagRefRow, "id" | "name" | "archivedAt">): CatalogTagRefView => ({
  id: row.id,
  name: row.name,
  archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
});

const tagRefSelection = {
  id: catalogTag.id,
  name: catalogTag.name,
  archivedAt: catalogTag.archivedAt,
};

const loadProductCategoryRef = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  productId: string,
): Promise<CatalogCategoryRefView | null> => {
  const [row] = await transaction
    .select(categoryRefSelection)
    .from(catalogProduct)
    .innerJoin(catalogCategory, eq(catalogCategory.id, catalogProduct.categoryId))
    .leftJoin(parentCategory, eq(parentCategory.id, catalogCategory.parentId))
    .where(eq(catalogProduct.id, productId));
  return row === undefined ? null : toCategoryRef(row);
};

const loadProductTagRefs = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  productId: string,
): Promise<CatalogTagRefView[]> => {
  const rows = await transaction
    .select(tagRefSelection)
    .from(catalogProductTag)
    .innerJoin(catalogTag, eq(catalogTag.id, catalogProductTag.tagId))
    .where(eq(catalogProductTag.productId, productId))
    .orderBy(asc(catalogTag.normalizedName), asc(catalogTag.id));
  return rows.map(toTagRef);
};

const readProductWithAttributes = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  row: ProductRow,
): Promise<ProductView> =>
  readProduct(
    row,
    await loadProductAttributes(transaction, row.id),
    await loadProductCategoryRef(transaction, row.id),
    await loadProductTagRefs(transaction, row.id),
  );

const resolveCategoryForProduct = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  categoryId: string,
): Promise<CatalogCategoryRefView> => {
  const [row] = await transaction
    .select({
      id: catalogCategory.id,
      name: catalogCategory.name,
      parentId: catalogCategory.parentId,
      archivedAt: catalogCategory.archivedAt,
    })
    .from(catalogCategory)
    .where(eq(catalogCategory.id, categoryId));
  if (row === undefined) throw new CatalogError("CATEGORY_NOT_FOUND");
  if (row.archivedAt !== null) throw new CatalogError("CATEGORY_ARCHIVED");
  let parent: CatalogTagRefView | null = null;
  if (row.parentId !== null) {
    const [parentRow] = await transaction
      .select({
        id: catalogCategory.id,
        name: catalogCategory.name,
        archivedAt: catalogCategory.archivedAt,
      })
      .from(catalogCategory)
      .where(eq(catalogCategory.id, row.parentId));
    if (parentRow !== undefined) {
      parent = {
        id: parentRow.id,
        name: parentRow.name,
        archivedAt: parentRow.archivedAt === null ? null : parentRow.archivedAt.getTime(),
      };
    }
  }
  return { id: row.id, name: row.name, archivedAt: null, parent };
};

const resolveTagsForProduct = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  tagIds: readonly string[],
  existingTagIds: ReadonlySet<string> = new Set(),
): Promise<CatalogTagRefView[]> => {
  if (tagIds.length === 0) return [];
  const rows = await transaction
    .select({
      id: catalogTag.id,
      name: catalogTag.name,
      normalizedName: catalogTag.normalizedName,
      archivedAt: catalogTag.archivedAt,
    })
    .from(catalogTag)
    .where(inArray(catalogTag.id, [...tagIds]));
  if (rows.length !== tagIds.length) throw new CatalogError("TAG_NOT_FOUND");
  for (const row of rows) {
    if (row.archivedAt !== null && !existingTagIds.has(row.id)) {
      throw new CatalogError("TAG_ARCHIVED");
    }
  }
  return [...rows]
    .sort((first, second) =>
      first.normalizedName < second.normalizedName
        ? -1
        : first.normalizedName > second.normalizedName
          ? 1
          : first.id < second.id
            ? -1
            : first.id > second.id
              ? 1
              : 0,
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      archivedAt: row.archivedAt === null ? null : row.archivedAt.getTime(),
    }));
};

const readVariantWithAttributes = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  row: VariantRow,
): Promise<VariantView> => {
  const attributes = await transaction
    .select({
      attributeId: catalogVariantAttributeValue.attributeId,
      name: catalogVariantAttribute.name,
      value: catalogVariantAttributeValue.value,
    })
    .from(catalogVariantAttributeValue)
    .innerJoin(
      catalogVariantAttribute,
      eq(catalogVariantAttribute.id, catalogVariantAttributeValue.attributeId),
    )
    .where(eq(catalogVariantAttributeValue.variantId, row.id))
    .orderBy(asc(catalogVariantAttribute.position), asc(catalogVariantAttribute.id));
  return { ...readVariantBase(row), attributes };
};

const insertVariant = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  productId: string,
  productAttributes: readonly VariantAttributeView[],
  entries: ReadonlyArray<{ attributeId: string; value: string }>,
  now: number,
): Promise<VariantView> => {
  const id = randomUUID();
  const combinationKey = combinationKeyFor(entries);
  await transaction.insert(catalogVariant).values({
    id,
    productId,
    combinationKey,
    archivedAt: null,
    createdAt: new Date(now),
    updatedAt: new Date(now),
  });
  if (entries.length > 0) {
    await transaction.insert(catalogVariantAttributeValue).values(
      entries.map((entry) => ({
        variantId: id,
        attributeId: entry.attributeId,
        value: entry.value,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })),
    );
  }
  const valuesByAttribute = new Map(
    entries.map((entry) => [entry.attributeId, entry.value] as const),
  );
  const attributes = productAttributes
    .filter((attribute) => valuesByAttribute.has(attribute.id))
    .map((attribute) => ({
      attributeId: attribute.id,
      name: attribute.name,
      value: valuesByAttribute.get(attribute.id) as string,
    }));
  return {
    id,
    productId,
    attributes,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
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
  attributeRows: Array<{
    id: string;
    productId: string;
    name: string;
    position: number;
  }>,
  valueRows: Array<{ variantId: string; attributeId: string; value: string }>,
  categoryRows: CategoryRefRow[],
  tagRows: TagRefRow[],
  projection: P,
): ProductFor<P>[] => {
  const categoriesByProduct = new Map<string, CatalogCategoryRefView>();
  for (const row of categoryRows) {
    categoriesByProduct.set(row.productId, toCategoryRef(row));
  }
  const tagsByProduct = new Map<string, CatalogTagRefView[]>();
  for (const row of tagRows) {
    const list = tagsByProduct.get(row.productId) ?? [];
    list.push(toTagRef(row));
    tagsByProduct.set(row.productId, list);
  }
  const presentationsByVariant = new Map<string, SalesPresentationView[]>();
  for (const row of presentationRows) {
    const presentation = projection === "administration"
      ? readAdministrationPresentation(row as AdministrationPresentationRow)
      : readSalesPresentation(row);
    const list = presentationsByVariant.get(row.variantId) ?? [];
    list.push(presentation);
    presentationsByVariant.set(row.variantId, list);
  }
  const attributesByProduct = new Map<string, VariantAttributeView[]>();
  for (const row of attributeRows) {
    const list = attributesByProduct.get(row.productId) ?? [];
    list.push({ id: row.id, name: row.name });
    attributesByProduct.set(row.productId, list);
  }
  const valuesByVariant = new Map<string, Map<string, string>>();
  for (const row of valueRows) {
    const values = valuesByVariant.get(row.variantId) ?? new Map<string, string>();
    values.set(row.attributeId, row.value);
    valuesByVariant.set(row.variantId, values);
  }
  const variantsByProduct = new Map<string, VariantView[]>();
  for (const row of variantRows) {
    const base = readVariantBase(row);
    const values = valuesByVariant.get(row.id) ?? new Map<string, string>();
    const attributes = (attributesByProduct.get(base.productId) ?? [])
      .filter((attribute) => values.has(attribute.id))
      .map((attribute) => ({
        attributeId: attribute.id,
        name: attribute.name,
        value: values.get(attribute.id) as string,
      }));
    const variant: VariantView = { ...base, attributes };
    const list = variantsByProduct.get(variant.productId) ?? [];
    list.push(variant);
    variantsByProduct.set(variant.productId, list);
  }
  const products = productRows.map((row) => {
    const product = readProduct(
      row,
      attributesByProduct.get(row.id) ?? [],
      categoriesByProduct.get(row.id) ?? null,
      tagsByProduct.get(row.id) ?? [],
    );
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
    const productQuery = db
      .select()
      .from(catalogProduct)
      .where(eq(catalogProduct.id, productId))
      .orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
    const variantQuery = db
      .select()
      .from(catalogVariant)
      .where(eq(catalogVariant.productId, productId))
      .orderBy(asc(catalogVariant.createdAt), asc(catalogVariant.id));
    const presentationColumns = projection === "administration"
      ? administrationPresentationSelection
      : salesPresentationSelection;
    const presentationQuery = db
      .select(presentationColumns)
      .from(catalogPresentation)
      .innerJoin(catalogVariant, eq(catalogVariant.id, catalogPresentation.variantId))
      .where(eq(catalogVariant.productId, productId))
      .orderBy(asc(catalogPresentation.createdAt), asc(catalogPresentation.id));
    const attributeQuery = db
      .select(attributeReadSelection)
      .from(catalogVariantAttribute)
      .where(eq(catalogVariantAttribute.productId, productId))
      .orderBy(asc(catalogVariantAttribute.position), asc(catalogVariantAttribute.id));
    const valueQuery = db
      .select(valueReadSelection)
      .from(catalogVariantAttributeValue)
      .innerJoin(
        catalogVariant,
        eq(catalogVariant.id, catalogVariantAttributeValue.variantId),
      )
      .where(eq(catalogVariant.productId, productId))
      .orderBy(
        asc(catalogVariantAttributeValue.variantId),
        asc(catalogVariantAttributeValue.attributeId),
      );
    const categoryQuery = db
      .select(categoryRefSelection)
      .from(catalogProduct)
      .innerJoin(catalogCategory, eq(catalogCategory.id, catalogProduct.categoryId))
      .leftJoin(parentCategory, eq(parentCategory.id, catalogCategory.parentId))
      .where(eq(catalogProduct.id, productId));
    const tagQuery = db
      .select({ productId: catalogProductTag.productId, ...tagRefSelection })
      .from(catalogProductTag)
      .innerJoin(catalogTag, eq(catalogTag.id, catalogProductTag.tagId))
      .where(eq(catalogProductTag.productId, productId))
      .orderBy(asc(catalogTag.normalizedName), asc(catalogTag.id));
    const [
      productRows,
      variantRows,
      presentationRows,
      attributeRows,
      valueRows,
      categoryRows,
      tagRows,
    ] = await db.batch([
      productQuery,
      variantQuery,
      presentationQuery,
      attributeQuery,
      valueQuery,
      categoryQuery,
      tagQuery,
    ]);
    return assembleCatalog(
      productRows,
      variantRows,
      presentationRows,
      attributeRows,
      valueRows,
      categoryRows,
      tagRows,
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

  const attributeQuery = db
    .select(attributeReadSelection)
    .from(catalogVariantAttribute)
    .where(
      inArray(
        catalogVariantAttribute.productId,
        buildPageSelection(db, conditions, limit),
      ),
    )
    .orderBy(
      asc(catalogVariantAttribute.productId),
      asc(catalogVariantAttribute.position),
      asc(catalogVariantAttribute.id),
    );
  const valueQuery = db
    .select(valueReadSelection)
    .from(catalogVariantAttributeValue)
    .where(
      inArray(
        catalogVariantAttributeValue.variantId,
        db
          .select({ id: catalogVariant.id })
          .from(catalogVariant)
          .where(and(...variantConditions)),
      ),
    )
    .orderBy(
      asc(catalogVariantAttributeValue.variantId),
      asc(catalogVariantAttributeValue.attributeId),
    );
  const categoryQuery = db
    .select(categoryRefSelection)
    .from(catalogProduct)
    .innerJoin(catalogCategory, eq(catalogCategory.id, catalogProduct.categoryId))
    .leftJoin(parentCategory, eq(parentCategory.id, catalogCategory.parentId))
    .where(inArray(catalogProduct.id, buildPageSelection(db, conditions, limit)));
  const tagQuery = db
    .select({ productId: catalogProductTag.productId, ...tagRefSelection })
    .from(catalogProductTag)
    .innerJoin(catalogTag, eq(catalogTag.id, catalogProductTag.tagId))
    .where(
      inArray(catalogProductTag.productId, buildPageSelection(db, conditions, limit)),
    )
    .orderBy(asc(catalogTag.normalizedName), asc(catalogTag.id));

  const [
    productRows,
    variantRows,
    presentationRows,
    attributeRows,
    valueRows,
    categoryRows,
    tagRows,
  ] = await db.batch([
    productQuery,
    variantQuery,
    presentationQuery,
    attributeQuery,
    valueQuery,
    categoryQuery,
    tagQuery,
  ]);
  return assembleCatalog(
    productRows,
    variantRows,
    presentationRows,
    attributeRows,
    valueRows,
    categoryRows,
    tagRows,
    projection,
  );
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
  const categoryId = data?.categoryId;
  const tagId = data?.tagId;
  const uncategorized = data?.uncategorized === true;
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
    if (categoryId !== undefined) {
      conditions.push(
        sql`${catalogProduct.categoryId} in (select "id" from "catalog_category" where "id" = ${categoryId} or "parent_id" = ${categoryId})`,
      );
    }
    if (tagId !== undefined) {
      conditions.push(
        sql`exists (select 1 from "catalog_product_tag" where "product_id" = ${catalogProduct.id} and "tag_id" = ${tagId})`,
      );
    }
    if (uncategorized) conditions.push(isNull(catalogProduct.categoryId));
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
          variantId: catalogVariant.id,
        })
        .from(catalogProduct)
        .leftJoin(catalogVariant, variantJoin);
      if (conditions.length > 0) candidatesQuery.where(and(...conditions));
      candidatesQuery.orderBy(asc(catalogProduct.createdAt), asc(catalogProduct.id));
      const candidateValuesQuery = db
        .select({
          variantId: catalogVariantAttributeValue.variantId,
          value: catalogVariantAttributeValue.value,
        })
        .from(catalogVariantAttributeValue)
        .innerJoin(
          catalogVariant,
          eq(catalogVariant.id, catalogVariantAttributeValue.variantId),
        )
        .innerJoin(
          catalogProduct,
          eq(catalogProduct.id, catalogVariant.productId),
        );
      const candidateValueConditions: SQL[] = [...conditions];
      if (!includeArchived) {
        candidateValueConditions.push(isNull(catalogVariant.archivedAt));
      }
      if (candidateValueConditions.length > 0) {
        candidateValuesQuery.where(and(...candidateValueConditions));
      }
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
      const matchingIds = [
        ...new Set(
          candidates
            .filter((row) =>
              matchesSearchWords(
                row.name,
                row.variantId === null
                  ? null
                  : { attributeValues: valuesByVariant.get(row.variantId) ?? [] },
                searchWords,
              ),
            )
            .map((row) => row.id),
        ),
      ];
      const pageIds = limit === undefined ? matchingIds : matchingIds.slice(0, limit);
      if (pageIds.length === 0) {
        return assembleCatalog([], [], [], [], [], [], [], projection);
      }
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
              matchesSearchWords(
                product.name,
                { attributeValues: variant.attributes.map((attribute) => attribute.value) },
                searchWords,
              ),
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
    const definitions: Array<{
      id: string;
      name: string;
      normalizedName: string;
      position: number;
    }> = [];
    const normalizedNames = new Set<string>();
    for (const [position, attribute] of (data.variantAttributes ?? []).entries()) {
      const normalizedName = normalizeAttributeName(attribute.name);
      if (normalizedNames.has(normalizedName)) {
        throw new CatalogError("DUPLICATE_ATTRIBUTE");
      }
      normalizedNames.add(normalizedName);
      definitions.push({
        id: randomUUID(),
        name: attribute.name,
        normalizedName,
        position,
      });
    }
    const variantAttributes: VariantAttributeView[] = definitions.map((definition) => ({
      id: definition.id,
      name: definition.name,
    }));
    const category =
      data.categoryId === undefined || data.categoryId === null
        ? null
        : await resolveCategoryForProduct(transaction, data.categoryId);
    const tags = await resolveTagsForProduct(transaction, data.tagIds ?? []);
    const product: ProductView = {
      id,
      name: data.name,
      variantAttributes,
      category,
      tags,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await transaction.insert(catalogProduct).values({
      id: product.id,
      name: product.name,
      categoryId: category === null ? null : category.id,
      archivedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    if (definitions.length > 0) {
      await transaction.insert(catalogVariantAttribute).values(
        definitions.map((definition) => ({
          id: definition.id,
          productId: id,
          name: definition.name,
          normalizedName: definition.normalizedName,
          position: definition.position,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })),
      );
    }
    if (data.tagIds !== undefined && data.tagIds.length > 0) {
      await transaction.insert(catalogProductTag).values(
        data.tagIds.map((tagId) => ({
          productId: id,
          tagId,
          createdAt: new Date(now),
          updatedAt: new Date(now),
        })),
      );
    }
    if (data.variants === undefined) return product;
    const definitionsByName = new Map(
      definitions.map((definition) => [definition.normalizedName, definition] as const),
    );
    const variants: VariantView[] = [];
    for (const variantInput of data.variants) {
      const usedAttributeIds = new Set<string>();
      const entries: Array<{ attributeId: string; value: string }> = [];
      for (const entry of variantInput.attributes ?? []) {
        const definition = definitionsByName.get(normalizeAttributeName(entry.attributeName));
        if (definition === undefined) throw new CatalogError("ATTRIBUTE_NOT_FOUND");
        if (usedAttributeIds.has(definition.id)) throw new CatalogError("INVALID_INPUT");
        usedAttributeIds.add(definition.id);
        entries.push({ attributeId: definition.id, value: entry.value });
      }
      variants.push(
        await insertVariant(transaction, id, variantAttributes, entries, now),
      );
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
    const productAttributes = await loadProductAttributes(transaction, productRow.id);
    const attributeIds = new Set(productAttributes.map((attribute) => attribute.id));
    const entries = data.attributes ?? [];
    for (const entry of entries) {
      if (!attributeIds.has(entry.attributeId)) {
        throw new CatalogError("ATTRIBUTE_NOT_FOUND");
      }
    }
    return insertVariant(transaction, productRow.id, productAttributes, entries, now);
  });
};

export const addVariantAttribute = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: AddVariantAttributeInput,
): Promise<VariantAttributeView> => {
  const data = parseInput(AddVariantAttributeSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [productRow] = await transaction
      .select({ id: catalogProduct.id, archivedAt: catalogProduct.archivedAt })
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!productRow) throw new CatalogError("PRODUCT_NOT_FOUND");
    if (productRow.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const normalizedName = normalizeAttributeName(data.name);
    const [duplicate] = await transaction
      .select({ id: catalogVariantAttribute.id })
      .from(catalogVariantAttribute)
      .where(
        and(
          eq(catalogVariantAttribute.productId, data.productId),
          eq(catalogVariantAttribute.normalizedName, normalizedName),
        ),
      );
    if (duplicate !== undefined) throw new CatalogError("DUPLICATE_ATTRIBUTE");
    const [last] = await transaction
      .select({ position: catalogVariantAttribute.position })
      .from(catalogVariantAttribute)
      .where(eq(catalogVariantAttribute.productId, data.productId))
      .orderBy(desc(catalogVariantAttribute.position))
      .limit(1);
    const position = last === undefined ? 0 : last.position + 1;
    await transaction.insert(catalogVariantAttribute).values({
      id,
      productId: data.productId,
      name: data.name,
      normalizedName,
      position,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    return { id, name: data.name };
  });
};

export const renameVariantAttribute = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: RenameVariantAttributeInput,
): Promise<VariantAttributeView> => {
  const data = parseInput(RenameVariantAttributeSchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [productRow] = await transaction
      .select({ id: catalogProduct.id, archivedAt: catalogProduct.archivedAt })
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!productRow) throw new CatalogError("PRODUCT_NOT_FOUND");
    if (productRow.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const [attributeRow] = await transaction
      .select()
      .from(catalogVariantAttribute)
      .where(
        and(
          eq(catalogVariantAttribute.id, data.attributeId),
          eq(catalogVariantAttribute.productId, data.productId),
        ),
      );
    if (!attributeRow) throw new CatalogError("ATTRIBUTE_NOT_FOUND");
    const normalizedName = normalizeAttributeName(data.name);
    const [duplicate] = await transaction
      .select({ id: catalogVariantAttribute.id })
      .from(catalogVariantAttribute)
      .where(
        and(
          eq(catalogVariantAttribute.productId, data.productId),
          eq(catalogVariantAttribute.normalizedName, normalizedName),
        ),
      );
    if (duplicate !== undefined && duplicate.id !== data.attributeId) {
      throw new CatalogError("DUPLICATE_ATTRIBUTE");
    }
    const updatedAt = Math.max(requestedNow, attributeRow.updatedAt.getTime() + 1);
    const update = await transaction
      .update(catalogVariantAttribute)
      .set({ name: data.name, normalizedName, updatedAt: new Date(updatedAt) })
      .where(
        and(
          eq(catalogVariantAttribute.id, data.attributeId),
          eq(catalogVariantAttribute.productId, data.productId),
        ),
      );
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { id: attributeRow.id, name: data.name };
  });
};

export const deleteVariantAttribute = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: DeleteVariantAttributeInput,
): Promise<VariantAttributeView> => {
  const data = parseInput(DeleteVariantAttributeSchema, input);
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [productRow] = await transaction
      .select({ id: catalogProduct.id, archivedAt: catalogProduct.archivedAt })
      .from(catalogProduct)
      .where(eq(catalogProduct.id, data.productId));
    if (!productRow) throw new CatalogError("PRODUCT_NOT_FOUND");
    if (productRow.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const [attributeRow] = await transaction
      .select()
      .from(catalogVariantAttribute)
      .where(
        and(
          eq(catalogVariantAttribute.id, data.attributeId),
          eq(catalogVariantAttribute.productId, data.productId),
        ),
      );
    if (!attributeRow) throw new CatalogError("ATTRIBUTE_NOT_FOUND");
    const [existingValue] = await transaction
      .select({ variantId: catalogVariantAttributeValue.variantId })
      .from(catalogVariantAttributeValue)
      .where(eq(catalogVariantAttributeValue.attributeId, data.attributeId))
      .limit(1);
    if (existingValue !== undefined) throw new CatalogError("ATTRIBUTE_HAS_VALUES");
    const deleted = await transaction
      .delete(catalogVariantAttribute)
      .where(
        and(
          eq(catalogVariantAttribute.id, data.attributeId),
          eq(catalogVariantAttribute.productId, data.productId),
        ),
      );
    if (deleted.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return { id: attributeRow.id, name: attributeRow.name };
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
    const existing = await readProductWithAttributes(transaction, row);
    if (existing.archivedAt !== null) throw new CatalogError("PRODUCT_ARCHIVED");
    const name = data.name ?? existing.name;
    let categoryId = row.categoryId;
    let category = existing.category;
    if (data.categoryId === null) {
      categoryId = null;
      category = null;
    } else if (data.categoryId !== undefined && data.categoryId !== row.categoryId) {
      category = await resolveCategoryForProduct(transaction, data.categoryId);
      categoryId = category.id;
    }
    const existingTagRows = await transaction
      .select({ tagId: catalogProductTag.tagId })
      .from(catalogProductTag)
      .where(eq(catalogProductTag.productId, data.productId));
    const existingTagIds = new Set(existingTagRows.map((entry) => entry.tagId));
    let tags = existing.tags;
    let requestedTagIds: string[] | null = null;
    if (data.tagIds !== undefined) {
      tags = await resolveTagsForProduct(transaction, data.tagIds, existingTagIds);
      requestedTagIds = data.tagIds;
    }
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogProduct)
      .set({ name, categoryId, updatedAt: new Date(updatedAt) })
      .where(eq(catalogProduct.id, data.productId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    if (requestedTagIds !== null) {
      const nextTagIds = new Set(requestedTagIds);
      for (const tagId of existingTagIds) {
        if (nextTagIds.has(tagId)) continue;
        await transaction
          .delete(catalogProductTag)
          .where(
            and(
              eq(catalogProductTag.productId, data.productId),
              eq(catalogProductTag.tagId, tagId),
            ),
          );
      }
      for (const tagId of requestedTagIds) {
        if (existingTagIds.has(tagId)) continue;
        await transaction.insert(catalogProductTag).values({
          productId: data.productId,
          tagId,
          createdAt: new Date(updatedAt),
          updatedAt: new Date(updatedAt),
        });
      }
    }
    return { ...existing, name, category, tags, updatedAt };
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
        combinationKey: catalogVariant.combinationKey,
        archivedAt: catalogVariant.archivedAt,
        createdAt: catalogVariant.createdAt,
        updatedAt: catalogVariant.updatedAt,
        productArchivedAt: catalogProduct.archivedAt,
      })
      .from(catalogVariant)
      .innerJoin(catalogProduct, eq(catalogProduct.id, catalogVariant.productId))
      .where(eq(catalogVariant.id, data.variantId));
    if (!row) throw new CatalogError("VARIANT_NOT_FOUND");
    const existing = readVariantBase(row);
    if (existing.archivedAt !== null || row.productArchivedAt !== null) {
      throw new CatalogError("VARIANT_ARCHIVED");
    }
    const productAttributes = await loadProductAttributes(transaction, row.productId);
    const attributeIds = new Set(productAttributes.map((attribute) => attribute.id));
    for (const entry of data.attributes) {
      if (!attributeIds.has(entry.attributeId)) {
        throw new CatalogError("ATTRIBUTE_NOT_FOUND");
      }
    }
    const existingValues = await transaction
      .select({
        attributeId: catalogVariantAttributeValue.attributeId,
        value: catalogVariantAttributeValue.value,
      })
      .from(catalogVariantAttributeValue)
      .where(eq(catalogVariantAttributeValue.variantId, data.variantId));
    const existingValuesByAttribute = new Map(
      existingValues.map((entry) => [entry.attributeId, entry.value] as const),
    );
    const nextValues = new Map(existingValuesByAttribute);
    for (const entry of data.attributes) {
      if (entry.value === null) {
        nextValues.delete(entry.attributeId);
      } else {
        nextValues.set(entry.attributeId, entry.value);
      }
    }
    const combinationKey = combinationKeyFor(
      [...nextValues.entries()].map(([attributeId, value]) => ({ attributeId, value })),
    );
    const updatedAt = Math.max(requestedNow, existing.updatedAt + 1);
    const update = await transaction
      .update(catalogVariant)
      .set({ combinationKey, updatedAt: new Date(updatedAt) })
      .where(eq(catalogVariant.id, data.variantId));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    for (const entry of data.attributes) {
      if (entry.value === null) {
        await transaction
          .delete(catalogVariantAttributeValue)
          .where(
            and(
              eq(catalogVariantAttributeValue.variantId, data.variantId),
              eq(catalogVariantAttributeValue.attributeId, entry.attributeId),
            ),
          );
      } else if (existingValuesByAttribute.has(entry.attributeId)) {
        await transaction
          .update(catalogVariantAttributeValue)
          .set({ value: entry.value, updatedAt: new Date(updatedAt) })
          .where(
            and(
              eq(catalogVariantAttributeValue.variantId, data.variantId),
              eq(catalogVariantAttributeValue.attributeId, entry.attributeId),
            ),
          );
      } else {
        await transaction.insert(catalogVariantAttributeValue).values({
          variantId: data.variantId,
          attributeId: entry.attributeId,
          value: entry.value,
          createdAt: new Date(updatedAt),
          updatedAt: new Date(updatedAt),
        });
      }
    }
    const attributes = productAttributes
      .filter((attribute) => nextValues.has(attribute.id))
      .map((attribute) => ({
        attributeId: attribute.id,
        name: attribute.name,
        value: nextValues.get(attribute.id) as string,
      }));
    return { ...existing, attributes, updatedAt };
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
    const existing = await readProductWithAttributes(transaction, row);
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
    const existing = await readProductWithAttributes(transaction, row);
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
    const existing = await readVariantWithAttributes(transaction, row);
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
    const existing = await readVariantWithAttributes(transaction, row);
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
