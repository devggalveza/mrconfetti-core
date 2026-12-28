import { Search } from "lucide-react";
import type { ReactNode } from "react";

export const CATALOG_PAGE_SIZES = [10, 20, 50] as const;
export type CatalogPageSize = (typeof CATALOG_PAGE_SIZES)[number];
export const CATALOG_DEFAULT_PAGE_SIZE: CatalogPageSize = 20;

export function parseCatalogPageSize(value: string): CatalogPageSize | null {
  const parsed = Number(value);
  return CATALOG_PAGE_SIZES.find((size) => size === parsed) ?? null;
}

export function CatalogListFilters({
  query,
  includeArchived,
  action,
  onQueryChange,
  onIncludeArchivedChange,
}: {
  query: string;
  includeArchived: boolean;
  action?: ReactNode;
  onQueryChange: (value: string) => void;
  onIncludeArchivedChange: (value: boolean) => void;
}) {
  return (
    <form
      aria-label="Filtrar catálogo"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      onSubmit={(event) => event.preventDefault()}
    >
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
    </form>
  );
}
