import { Search } from "lucide-react";
import type { ReactNode } from "react";
import {
  catalogCategoryLabel,
  orderCatalogCategories,
} from "@/components/catalog-category-select";
import { Button } from "@/components/ui/button";
import { useClassification } from "@/lib/catalog-classification";

export const CATALOG_PAGE_SIZES = [10, 20, 50] as const;
export type CatalogPageSize = (typeof CATALOG_PAGE_SIZES)[number];
export const CATALOG_DEFAULT_PAGE_SIZE: CatalogPageSize = 20;

export function parseCatalogPageSize(value: string): CatalogPageSize | null {
  const parsed = Number(value);
  return CATALOG_PAGE_SIZES.find((size) => size === parsed) ?? null;
}

const FILTER_CONTROL_CLASS =
  "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 sm:w-auto";

export function CatalogListFilters({
  query,
  includeArchived,
  categoryId,
  tagId,
  uncategorized,
  hasActiveFilters,
  action,
  onQueryChange,
  onIncludeArchivedChange,
  onCategoryChange,
  onTagChange,
  onUncategorizedChange,
  onClearFilters,
}: {
  query: string;
  includeArchived: boolean;
  categoryId?: string;
  tagId?: string;
  uncategorized: boolean;
  hasActiveFilters: boolean;
  action?: ReactNode;
  onQueryChange: (value: string) => void;
  onIncludeArchivedChange: (value: boolean) => void;
  onCategoryChange: (value: string | undefined) => void;
  onTagChange: (value: string | undefined) => void;
  onUncategorizedChange: (value: boolean) => void;
  onClearFilters: () => void;
}) {
  const classification = useClassification();
  const orderedCategories = orderCatalogCategories(classification.categories);
  const classificationDisabled = classification.isLoading || classification.isError;

  return (
    <form
      aria-label="Filtrar catálogo"
      className="space-y-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
          <div className="relative w-full sm:w-80">
            <label htmlFor="catalog-search" className="sr-only">
              Buscar producto o atributo
            </label>
            <input
              id="catalog-search"
              name="query"
              type="search"
              autoComplete="off"
              placeholder="Buscar producto o atributo"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
          <label
            htmlFor="catalog-include-archived"
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <input
              id="catalog-include-archived"
              name="includeArchived"
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => onIncludeArchivedChange(event.target.checked)}
              className="size-4 rounded accent-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            Mostrar archivados
          </label>
        </div>
        {action ? <div className="flex shrink-0 sm:justify-end">{action}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="catalog-category-filter" className="sr-only">
          Categoría
        </label>
        <select
          id="catalog-category-filter"
          name="categoryId"
          value={categoryId ?? ""}
          disabled={classificationDisabled || uncategorized}
          onChange={(event) => {
            const next = event.target.value;
            onCategoryChange(next.length > 0 ? next : undefined);
          }}
          className={FILTER_CONTROL_CLASS}
        >
          <option value="">Todas las categorías</option>
          {orderedCategories.map((category) => (
            <option key={category.id} value={category.id}>
              {catalogCategoryLabel(category, classification.categories)}
            </option>
          ))}
        </select>
        <label htmlFor="catalog-tag-filter" className="sr-only">
          Etiqueta
        </label>
        <select
          id="catalog-tag-filter"
          name="tagId"
          value={tagId ?? ""}
          disabled={classificationDisabled}
          onChange={(event) => {
            const next = event.target.value;
            onTagChange(next.length > 0 ? next : undefined);
          }}
          className={FILTER_CONTROL_CLASS}
        >
          <option value="">Todas las etiquetas</option>
          {classification.tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
        <label
          htmlFor="catalog-uncategorized-filter"
          className="flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium"
        >
          <input
            id="catalog-uncategorized-filter"
            name="uncategorized"
            type="checkbox"
            checked={uncategorized}
            disabled={classificationDisabled}
            onChange={(event) => onUncategorizedChange(event.target.checked)}
            className="size-4 rounded accent-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
          Sin categoría
        </label>
        {hasActiveFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
            Limpiar filtros
          </Button>
        ) : null}
      </div>
      {classification.isError ? (
        <p role="alert" className="text-sm text-destructive">
          No pudimos cargar las categorías y las etiquetas para filtrar.
        </p>
      ) : null}
    </form>
  );
}
