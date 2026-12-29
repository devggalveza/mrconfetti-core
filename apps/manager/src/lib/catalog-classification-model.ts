import type { CatalogCategory } from "@mrconfetti-core/api";

export type CategoryForestNode = {
  category: CatalogCategory;
  children: CatalogCategory[];
};

function compareCategoryOrder(first: CatalogCategory, second: CatalogCategory): number {
  if (first.sortOrder !== second.sortOrder) {
    return first.sortOrder - second.sortOrder;
  }
  const byName = first.name.localeCompare(second.name, "es", { sensitivity: "base" });
  if (byName !== 0) {
    return byName;
  }
  return first.id.localeCompare(second.id);
}

export function buildCategoryForest(
  categories: readonly CatalogCategory[],
): CategoryForestNode[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const roots: CatalogCategory[] = [];
  const childrenByParent = new Map<string, CatalogCategory[]>();

  for (const category of categories) {
    const parent = category.parentId === null ? null : byId.get(category.parentId);
    if (
      parent === null ||
      parent === undefined ||
      parent.id === category.id ||
      parent.parentId !== null
    ) {
      roots.push(category);
      continue;
    }
    const children = childrenByParent.get(parent.id) ?? [];
    children.push(category);
    childrenByParent.set(parent.id, children);
  }

  return [...roots]
    .sort(compareCategoryOrder)
    .map((category) => ({
      category,
      children: [...(childrenByParent.get(category.id) ?? [])].sort(compareCategoryOrder),
    }));
}

export function categoryParentOptions(
  categories: readonly CatalogCategory[],
  currentId?: string,
): CatalogCategory[] {
  return categories
    .filter(
      (category) =>
        category.archivedAt === null &&
        category.parentId === null &&
        category.id !== currentId,
    )
    .sort(compareCategoryOrder);
}

export function categoryHasChildren(
  categories: readonly CatalogCategory[],
  categoryId: string,
): boolean {
  return categories.some((category) => category.parentId === categoryId);
}

export type ClassificationPage<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

export function paginateClassification<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): ClassificationPage<T> {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const clampedPage = Math.min(Math.max(1, Math.trunc(page)), totalPages);
  const start = (clampedPage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: clampedPage,
    pageSize,
    totalItems,
    totalPages,
    hasPrevious: clampedPage > 1,
    hasNext: clampedPage < totalPages,
  };
}

export function classificationConflictCopy(message: string | null): string {
  const normalized = (message ?? "").toLowerCase();
  if (normalized.includes("children")) {
    return "No se puede archivar porque tiene subcategorías.";
  }
  if (normalized.includes("products")) {
    return "No se puede archivar porque tiene productos activos.";
  }
  if (
    normalized.includes("name") &&
    (normalized.includes("exists") || normalized.includes("duplicate"))
  ) {
    return "Ya existe un registro con ese nombre.";
  }
  if (
    normalized.includes("parent") ||
    normalized.includes("cycle") ||
    normalized.includes("hierarchy")
  ) {
    return "La categoría padre no es válida.";
  }
  if (normalized === "catalog category is archived") {
    return "La categoría está archivada y no se puede modificar.";
  }
  if (normalized === "catalog tag is archived") {
    return "La etiqueta está archivada y no se puede modificar.";
  }
  if (normalized.includes("archived")) {
    return "El registro está archivado y no se puede modificar.";
  }
  return "Otro cambio se guardó al mismo tiempo; intentá de nuevo.";
}
