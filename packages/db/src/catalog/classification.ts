import { randomUUID } from "node:crypto";

import { and, asc, count, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { OpaqueIdSchema, UtcEpochMsSchema } from "../conventions";
import type { Database, DatabaseTransaction } from "../database";
import { foldSearchText, parseSearchWords } from "../search";
import {
  CatalogError,
  ensureReadable,
  mapError,
  normalizeName,
  parseInput,
  withCatalogWriteTransaction,
} from "./core";
import { catalogCategory, catalogProduct, catalogProductTag, catalogTag } from "./schema";

export interface CatalogTagRefView {
  id: string;
  name: string;
  archivedAt: number | null;
}
export interface CatalogCategoryRefView extends CatalogTagRefView {
  parent: CatalogTagRefView | null;
}
export interface CatalogTagView extends CatalogTagRefView {
  productCount: number;
}
export interface CatalogCategoryView extends CatalogTagRefView {
  parentId: string | null;
  sortOrder: number;
  productCount: number;
}

const TimestampSchema = UtcEpochMsSchema.min(0);
const NameSchema = z.string().trim().min(1);
const SortOrderSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const ListClassificationSchema = z
  .object({
    query: z.string().trim().max(100).optional(),
    includeArchived: z.boolean().optional(),
  })
  .optional();
const CreateCategorySchema = z.object({
  name: NameSchema,
  parentId: OpaqueIdSchema.nullable().optional(),
  sortOrder: SortOrderSchema.optional(),
  now: TimestampSchema.optional(),
});
const UpdateCategorySchema = z
  .object({
    name: NameSchema.optional(),
    parentId: OpaqueIdSchema.nullable().optional(),
    sortOrder: SortOrderSchema.optional(),
    now: TimestampSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.parentId !== undefined || value.sortOrder !== undefined,
  );
const CreateTagSchema = z.object({
  name: NameSchema,
  now: TimestampSchema.optional(),
});
const UpdateTagSchema = z.object({
  name: NameSchema,
  now: TimestampSchema.optional(),
});

export type ListClassificationInput = z.infer<typeof ListClassificationSchema>;
export type CreateCategoryInput = z.infer<typeof CreateCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof UpdateCategorySchema>;
export type CreateTagInput = z.infer<typeof CreateTagSchema>;
export type UpdateTagInput = z.infer<typeof UpdateTagSchema>;

type CategoryRow = typeof catalogCategory.$inferSelect;
type TagRow = typeof catalogTag.$inferSelect;

const toMs = (value: Date | null): number | null => (value === null ? null : value.getTime());

const readTagView = (row: TagRow, productCount: number): CatalogTagView => ({
  id: row.id,
  name: row.name,
  archivedAt: toMs(row.archivedAt),
  productCount,
});

const readCategoryView = (row: CategoryRow, productCount: number): CatalogCategoryView => ({
  id: row.id,
  name: row.name,
  archivedAt: toMs(row.archivedAt),
  parentId: row.parentId,
  sortOrder: row.sortOrder,
  productCount,
});

const matchesQuery = (name: string, query: string | undefined): boolean => {
  if (query === undefined || query.length === 0) return true;
  const words = parseSearchWords(query);
  if (words.length === 0) return true;
  const text = foldSearchText(name);
  return words.every((word) => text.includes(word));
};

const activeCategoryCountsQuery = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
) =>
  db
    .select({ categoryId: catalogProduct.categoryId, total: count() })
    .from(catalogProduct)
    .where(and(isNull(catalogProduct.archivedAt), isNotNull(catalogProduct.categoryId)))
    .groupBy(catalogProduct.categoryId);

const activeTagCountsQuery = <TSchema extends Record<string, unknown>>(db: Database<TSchema>) =>
  db
    .select({ tagId: catalogProductTag.tagId, total: count() })
    .from(catalogProductTag)
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogProductTag.productId))
    .where(isNull(catalogProduct.archivedAt))
    .groupBy(catalogProductTag.tagId);

const categorySubtreeProductCount = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  categoryId: string,
): Promise<number> => {
  const [row] = await transaction
    .select({ total: count() })
    .from(catalogProduct)
    .where(
      and(
        isNull(catalogProduct.archivedAt),
        or(
          eq(catalogProduct.categoryId, categoryId),
          inArray(
            catalogProduct.categoryId,
            transaction
              .select({ id: catalogCategory.id })
              .from(catalogCategory)
              .where(eq(catalogCategory.parentId, categoryId)),
          ),
        ),
      ),
    );
  return row?.total ?? 0;
};

const tagProductCount = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  tagId: string,
): Promise<number> => {
  const [row] = await transaction
    .select({ total: count() })
    .from(catalogProductTag)
    .innerJoin(catalogProduct, eq(catalogProduct.id, catalogProductTag.productId))
    .where(and(eq(catalogProductTag.tagId, tagId), isNull(catalogProduct.archivedAt)));
  return row?.total ?? 0;
};

const compareByName = (first: CategoryRow, second: CategoryRow): number =>
  first.sortOrder - second.sortOrder ||
  (first.normalizedName < second.normalizedName
    ? -1
    : first.normalizedName > second.normalizedName
      ? 1
      : first.id < second.id
        ? -1
        : first.id > second.id
          ? 1
          : 0);

export const listCategories = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListClassificationInput,
): Promise<CatalogCategoryView[]> => {
  const data = parseInput(ListClassificationSchema, input);
  const includeArchived = data?.includeArchived ?? false;
  const query = data?.query;
  ensureReadable(db);
  try {
    const [categoryRows, countRows] = await db.batch([
      db
        .select()
        .from(catalogCategory)
        .orderBy(asc(catalogCategory.sortOrder), asc(catalogCategory.normalizedName), asc(catalogCategory.id)),
      activeCategoryCountsQuery(db),
    ]);
    const directCounts = new Map<string, number>();
    for (const row of countRows) {
      if (row.categoryId !== null) directCounts.set(row.categoryId, row.total);
    }
    const childrenDirectSum = new Map<string, number>();
    for (const row of categoryRows) {
      if (row.parentId === null) continue;
      const current = childrenDirectSum.get(row.parentId) ?? 0;
      childrenDirectSum.set(row.parentId, current + (directCounts.get(row.id) ?? 0));
    }
    const productCountFor = (row: CategoryRow): number =>
      (directCounts.get(row.id) ?? 0) + (childrenDirectSum.get(row.id) ?? 0);
    const visible = categoryRows.filter(
      (row) =>
        (includeArchived || row.archivedAt === null) && matchesQuery(row.name, query),
    );
    const visibleIds = new Set(visible.map((row) => row.id));
    const childrenByParent = new Map<string, CategoryRow[]>();
    for (const row of visible) {
      if (row.parentId === null || !visibleIds.has(row.parentId)) continue;
      const list = childrenByParent.get(row.parentId) ?? [];
      list.push(row);
      childrenByParent.set(row.parentId, list);
    }
    const roots = visible
      .filter((row) => row.parentId === null || !visibleIds.has(row.parentId))
      .sort(compareByName);
    const ordered: CategoryRow[] = [];
    for (const root of roots) {
      ordered.push(root);
      ordered.push(...(childrenByParent.get(root.id) ?? []).sort(compareByName));
    }
    return ordered.map((row) => readCategoryView(row, productCountFor(row)));
  } catch (error) {
    throw mapError(error);
  }
};

export const getCategory = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  categoryId: string,
): Promise<CatalogCategoryView | null> => {
  const id = parseInput(OpaqueIdSchema, categoryId);
  ensureReadable(db);
  try {
    const [rows, countRows] = await db.batch([
      db
        .select()
        .from(catalogCategory)
        .where(or(eq(catalogCategory.id, id), eq(catalogCategory.parentId, id))),
      db
        .select({ categoryId: catalogProduct.categoryId, total: count() })
        .from(catalogProduct)
        .where(
          and(
            isNull(catalogProduct.archivedAt),
            or(
              eq(catalogProduct.categoryId, id),
              inArray(
                catalogProduct.categoryId,
                db
                  .select({ id: catalogCategory.id })
                  .from(catalogCategory)
                  .where(eq(catalogCategory.parentId, id)),
              ),
            ),
          ),
        )
        .groupBy(catalogProduct.categoryId),
    ]);
    const row = rows.find((entry) => entry.id === id);
    if (row === undefined) return null;
    const total = countRows.reduce((sum, entry) => sum + entry.total, 0);
    return readCategoryView(row, total);
  } catch (error) {
    throw mapError(error);
  }
};

export const listTags = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input?: ListClassificationInput,
): Promise<CatalogTagView[]> => {
  const data = parseInput(ListClassificationSchema, input);
  const includeArchived = data?.includeArchived ?? false;
  const query = data?.query;
  ensureReadable(db);
  try {
    const [tagRows, countRows] = await db.batch([
      db.select().from(catalogTag).orderBy(asc(catalogTag.normalizedName), asc(catalogTag.id)),
      activeTagCountsQuery(db),
    ]);
    const counts = new Map<string, number>();
    for (const row of countRows) counts.set(row.tagId, row.total);
    return tagRows
      .filter(
        (row) => (includeArchived || row.archivedAt === null) && matchesQuery(row.name, query),
      )
      .map((row) => readTagView(row, counts.get(row.id) ?? 0));
  } catch (error) {
    throw mapError(error);
  }
};

const siblingCondition = (parentId: string | null, normalizedName: string) =>
  and(
    eq(catalogCategory.normalizedName, normalizedName),
    parentId === null
      ? isNull(catalogCategory.parentId)
      : eq(catalogCategory.parentId, parentId),
  );

export const createCategory = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: CreateCategoryInput,
): Promise<CatalogCategoryView> => {
  const data = parseInput(CreateCategorySchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  const parentId = data.parentId ?? null;
  const normalizedName = normalizeName(data.name);
  const sortOrder = data.sortOrder ?? 0;
  return withCatalogWriteTransaction(db, async (transaction) => {
    if (parentId !== null) {
      const [parent] = await transaction
        .select({
          id: catalogCategory.id,
          parentId: catalogCategory.parentId,
          archivedAt: catalogCategory.archivedAt,
        })
        .from(catalogCategory)
        .where(eq(catalogCategory.id, parentId));
      if (parent === undefined) throw new CatalogError("CATEGORY_NOT_FOUND");
      if (parent.archivedAt !== null) throw new CatalogError("CATEGORY_ARCHIVED");
      if (parent.parentId !== null) throw new CatalogError("INVALID_CATEGORY_PARENT");
    }
    const [duplicate] = await transaction
      .select({ id: catalogCategory.id })
      .from(catalogCategory)
      .where(siblingCondition(parentId, normalizedName))
      .limit(1);
    if (duplicate !== undefined) throw new CatalogError("DUPLICATE_CATEGORY");
    await transaction.insert(catalogCategory).values({
      id,
      name: data.name,
      normalizedName,
      parentId,
      sortOrder,
      createdAt: new Date(now),
      updatedAt: new Date(now),
      archivedAt: null,
    });
    return {
      id,
      name: data.name,
      archivedAt: null,
      parentId,
      sortOrder,
      productCount: 0,
    };
  });
};

export const updateCategory = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<CatalogCategoryView> => {
  const id = parseInput(OpaqueIdSchema, categoryId);
  const data = parseInput(UpdateCategorySchema, input);
  const requestedNow = data.now ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogCategory)
      .where(eq(catalogCategory.id, id));
    if (row === undefined) throw new CatalogError("CATEGORY_NOT_FOUND");
    if (row.archivedAt !== null) throw new CatalogError("CATEGORY_ARCHIVED");
    const name = data.name ?? row.name;
    const normalizedName = data.name === undefined ? row.normalizedName : normalizeName(name);
    let parentId = row.parentId;
    if (data.parentId !== undefined) {
      if (data.parentId === null) {
        parentId = null;
      } else {
        if (data.parentId === id) throw new CatalogError("INVALID_CATEGORY_PARENT");
        const [parent] = await transaction
          .select({
            id: catalogCategory.id,
            parentId: catalogCategory.parentId,
            archivedAt: catalogCategory.archivedAt,
          })
          .from(catalogCategory)
          .where(eq(catalogCategory.id, data.parentId));
        if (parent === undefined) throw new CatalogError("CATEGORY_NOT_FOUND");
        if (parent.archivedAt !== null) throw new CatalogError("CATEGORY_ARCHIVED");
        if (parent.parentId !== null) throw new CatalogError("INVALID_CATEGORY_PARENT");
        const [child] = await transaction
          .select({ id: catalogCategory.id })
          .from(catalogCategory)
          .where(eq(catalogCategory.parentId, id))
          .limit(1);
        if (child !== undefined) throw new CatalogError("INVALID_CATEGORY_PARENT");
        parentId = data.parentId;
      }
    }
    if (name !== row.name || parentId !== row.parentId) {
      const [duplicate] = await transaction
        .select({ id: catalogCategory.id })
        .from(catalogCategory)
        .where(siblingCondition(parentId, normalizedName))
        .limit(1);
      if (duplicate !== undefined && duplicate.id !== id) {
        throw new CatalogError("DUPLICATE_CATEGORY");
      }
    }
    const sortOrder = data.sortOrder ?? row.sortOrder;
    const updatedAt = Math.max(requestedNow, row.updatedAt.getTime() + 1);
    const update = await transaction
      .update(catalogCategory)
      .set({ name, normalizedName, parentId, sortOrder, updatedAt: new Date(updatedAt) })
      .where(eq(catalogCategory.id, id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    const productCount = await categorySubtreeProductCount(transaction, id);
    return {
      id,
      name,
      archivedAt: null,
      parentId,
      sortOrder,
      productCount,
    };
  });
};

export const setCategoryArchived = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  categoryId: string,
  archived: boolean,
  now?: number,
): Promise<CatalogCategoryView> => {
  const id = parseInput(OpaqueIdSchema, categoryId);
  if (typeof archived !== "boolean") throw new CatalogError("INVALID_INPUT");
  const requestedNow = parseInput(TimestampSchema.optional(), now) ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction
      .select()
      .from(catalogCategory)
      .where(eq(catalogCategory.id, id));
    if (row === undefined) throw new CatalogError("CATEGORY_NOT_FOUND");
    if (archived) {
      if (row.archivedAt !== null) {
        return readCategoryView(row, await categorySubtreeProductCount(transaction, id));
      }
      const [child] = await transaction
        .select({ id: catalogCategory.id })
        .from(catalogCategory)
        .where(eq(catalogCategory.parentId, id))
        .limit(1);
      if (child !== undefined) throw new CatalogError("CATEGORY_HAS_CHILDREN");
      const [activeProduct] = await transaction
        .select({ id: catalogProduct.id })
        .from(catalogProduct)
        .where(and(eq(catalogProduct.categoryId, id), isNull(catalogProduct.archivedAt)))
        .limit(1);
      if (activeProduct !== undefined) throw new CatalogError("CATEGORY_HAS_PRODUCTS");
    } else if (row.archivedAt === null) {
      return readCategoryView(row, await categorySubtreeProductCount(transaction, id));
    }
    const updatedAt = Math.max(requestedNow, row.updatedAt.getTime() + 1);
    const archivedAt = archived ? new Date(updatedAt) : null;
    const update = await transaction
      .update(catalogCategory)
      .set({ archivedAt, updatedAt: new Date(updatedAt) })
      .where(eq(catalogCategory.id, id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    const productCount = await categorySubtreeProductCount(transaction, id);
    return readCategoryView(
      { ...row, archivedAt, updatedAt: new Date(updatedAt) },
      productCount,
    );
  });
};

export const createTag = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: CreateTagInput,
): Promise<CatalogTagView> => {
  const data = parseInput(CreateTagSchema, input);
  const now = data.now ?? Date.now();
  const id = randomUUID();
  const normalizedName = normalizeName(data.name);
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [duplicate] = await transaction
      .select({ id: catalogTag.id })
      .from(catalogTag)
      .where(eq(catalogTag.normalizedName, normalizedName))
      .limit(1);
    if (duplicate !== undefined) throw new CatalogError("DUPLICATE_TAG");
    await transaction.insert(catalogTag).values({
      id,
      name: data.name,
      normalizedName,
      createdAt: new Date(now),
      updatedAt: new Date(now),
      archivedAt: null,
    });
    return { id, name: data.name, archivedAt: null, productCount: 0 };
  });
};

export const updateTag = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  tagId: string,
  input: UpdateTagInput,
): Promise<CatalogTagView> => {
  const id = parseInput(OpaqueIdSchema, tagId);
  const data = parseInput(UpdateTagSchema, input);
  const requestedNow = data.now ?? Date.now();
  const normalizedName = normalizeName(data.name);
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction.select().from(catalogTag).where(eq(catalogTag.id, id));
    if (row === undefined) throw new CatalogError("TAG_NOT_FOUND");
    if (row.archivedAt !== null) throw new CatalogError("TAG_ARCHIVED");
    if (normalizedName !== row.normalizedName) {
      const [duplicate] = await transaction
        .select({ id: catalogTag.id })
        .from(catalogTag)
        .where(eq(catalogTag.normalizedName, normalizedName))
        .limit(1);
      if (duplicate !== undefined && duplicate.id !== id) {
        throw new CatalogError("DUPLICATE_TAG");
      }
    }
    const updatedAt = Math.max(requestedNow, row.updatedAt.getTime() + 1);
    const update = await transaction
      .update(catalogTag)
      .set({ name: data.name, normalizedName, updatedAt: new Date(updatedAt) })
      .where(eq(catalogTag.id, id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return readTagView(
      { ...row, name: data.name, normalizedName, updatedAt: new Date(updatedAt) },
      await tagProductCount(transaction, id),
    );
  });
};

export const setTagArchived = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  tagId: string,
  archived: boolean,
  now?: number,
): Promise<CatalogTagView> => {
  const id = parseInput(OpaqueIdSchema, tagId);
  if (typeof archived !== "boolean") throw new CatalogError("INVALID_INPUT");
  const requestedNow = parseInput(TimestampSchema.optional(), now) ?? Date.now();
  return withCatalogWriteTransaction(db, async (transaction) => {
    const [row] = await transaction.select().from(catalogTag).where(eq(catalogTag.id, id));
    if (row === undefined) throw new CatalogError("TAG_NOT_FOUND");
    if (archived && row.archivedAt !== null) {
      return readTagView(row, await tagProductCount(transaction, id));
    }
    if (!archived && row.archivedAt === null) {
      return readTagView(row, await tagProductCount(transaction, id));
    }
    const updatedAt = Math.max(requestedNow, row.updatedAt.getTime() + 1);
    const archivedAt = archived ? new Date(updatedAt) : null;
    const update = await transaction
      .update(catalogTag)
      .set({ archivedAt, updatedAt: new Date(updatedAt) })
      .where(eq(catalogTag.id, id));
    if (update.rowsAffected !== 1) throw new CatalogError("PERSISTENCE_FAILED");
    return readTagView(
      { ...row, archivedAt, updatedAt: new Date(updatedAt) },
      await tagProductCount(transaction, id),
    );
  });
};
