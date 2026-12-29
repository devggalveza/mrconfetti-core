import { SearchSelect } from "@/components/ui/search-select";
import type { CatalogCategory, CatalogCategoryRef } from "@/lib/catalog-contracts";

function compareCategories(first: CatalogCategory, second: CatalogCategory): number {
  return (
    first.sortOrder - second.sortOrder ||
    first.name.localeCompare(second.name, "es") ||
    first.id.localeCompare(second.id)
  );
}

export function orderCatalogCategories(categories: readonly CatalogCategory[]): CatalogCategory[] {
  const roots = categories
    .filter((category) => category.parentId === null)
    .sort(compareCategories);
  const ordered: CatalogCategory[] = [];
  for (const root of roots) {
    ordered.push(root);
    ordered.push(
      ...categories
        .filter((category) => category.parentId === root.id)
        .sort(compareCategories),
    );
  }
  for (const category of categories) {
    if (
      category.parentId !== null &&
      !ordered.some((item) => item.id === category.id)
    ) {
      ordered.push(category);
    }
  }
  return ordered;
}

export function catalogCategoryLabel(
  category: Pick<CatalogCategory, "id" | "name" | "parentId">,
  categories: readonly Pick<CatalogCategory, "id" | "name" | "parentId">[],
): string {
  const parent =
    category.parentId === null
      ? undefined
      : categories.find((item) => item.id === category.parentId);
  return parent === undefined ? category.name : `${parent.name} / ${category.name}`;
}

function categoryOptionFromRef(ref: CatalogCategoryRef): CatalogCategory {
  return {
    id: ref.id,
    name: ref.name,
    archivedAt: ref.archivedAt,
    parentId: ref.parent?.id ?? null,
    sortOrder: Number.MAX_SAFE_INTEGER,
    productCount: 0,
  };
}

export function CatalogCategorySelect({
  idPrefix,
  categories,
  knownCategories = [],
  value,
  disabled = false,
  label = "Categoría",
  searchLabel = "Buscar categoría",
  emptyLabel = "Sin categoría",
  onChange,
}: {
  idPrefix: string;
  categories: readonly CatalogCategory[];
  knownCategories?: readonly CatalogCategoryRef[];
  value: string | null;
  disabled?: boolean;
  label?: string;
  searchLabel?: string;
  emptyLabel?: string;
  onChange: (value: string | null) => void;
}) {
  const labelById = new Map<string, Pick<CatalogCategory, "id" | "name" | "parentId">>();
  for (const category of categories) {
    labelById.set(category.id, {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
    });
  }
  for (const ref of knownCategories) {
    if (!labelById.has(ref.id)) {
      labelById.set(ref.id, { id: ref.id, name: ref.name, parentId: ref.parent?.id ?? null });
    }
    if (ref.parent !== null && !labelById.has(ref.parent.id)) {
      labelById.set(ref.parent.id, {
        id: ref.parent.id,
        name: ref.parent.name,
        parentId: null,
      });
    }
  }
  const labelCategories = [...labelById.values()];
  const options = [
    ...categories,
    ...knownCategories
      .filter(
        (ref) =>
          ref.id === value && !categories.some((category) => category.id === ref.id),
      )
      .map(categoryOptionFromRef),
  ];
  const choices = orderCatalogCategories(options).map((category) => {
    const text = catalogCategoryLabel(category, labelCategories);
    return { id: category.id, label: category.archivedAt === null ? text : `${text} (archivada)` };
  });

  return (
    <SearchSelect
      id={`${idPrefix}-select`}
      label={label}
      placeholder={searchLabel}
      options={[{ id: "", label: emptyLabel }, ...choices]}
      value={choices.find((option) => option.id === value) ?? null}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
