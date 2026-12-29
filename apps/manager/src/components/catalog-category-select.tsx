import { useState } from "react";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import type { CatalogCategory, CatalogCategoryRef } from "@/lib/catalog-contracts";
import { cn } from "@/lib/utils";

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function searchWords(query: string): string[] {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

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
  const [search, setSearch] = useState("");
  const searchId = `${idPrefix}-search`;
  const selectId = `${idPrefix}-select`;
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
  const ordered = orderCatalogCategories(options);
  const words = searchWords(search);
  const optionLabel = (category: CatalogCategory) => {
    const labelText = catalogCategoryLabel(category, labelCategories);
    return category.archivedAt === null ? labelText : `${labelText} (archivada)`;
  };
  const filtered =
    words.length === 0
      ? ordered
      : ordered.filter((category) => {
          const text = normalizeSearchText(
            catalogCategoryLabel(category, labelCategories),
          );
          return words.every((word) => text.includes(word));
        });
  const selected =
    value === null ? undefined : options.find((category) => category.id === value);
  const listed =
    selected !== undefined && !filtered.some((category) => category.id === selected.id)
      ? [selected, ...filtered]
      : filtered;

  return (
    <div className="space-y-2">
      <label htmlFor={selectId} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      <input
        id={searchId}
        type="search"
        autoComplete="off"
        aria-label={searchLabel}
        placeholder={searchLabel}
        value={search}
        disabled={disabled}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
          }
        }}
        className={cn(FIELD_INPUT_CLASS, "h-9")}
      />
      <select
        id={selectId}
        name="categoryId"
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next.length > 0 ? next : null);
        }}
        className={cn(FIELD_INPUT_CLASS)}
      >
        <option value="">{emptyLabel}</option>
        {listed.map((category) => (
          <option key={category.id} value={category.id}>
            {optionLabel(category)}
          </option>
        ))}
      </select>
      {search.trim().length > 0 && filtered.length === 0 ? (
        <p role="status" className="text-xs text-muted-foreground">
          No encontramos categorías con esa búsqueda.
        </p>
      ) : null}
    </div>
  );
}
