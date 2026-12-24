import { Search } from "lucide-react";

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
  pageSize,
  onQueryChange,
  onIncludeArchivedChange,
  onPageSizeChange,
}: {
  query: string;
  includeArchived: boolean;
  pageSize: CatalogPageSize;
  onQueryChange: (value: string) => void;
  onIncludeArchivedChange: (value: boolean) => void;
  onPageSizeChange: (value: CatalogPageSize) => void;
}) {
  return (
    <form
      aria-label="Filtrar catálogo"
      className="flex flex-wrap items-center justify-between gap-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="relative w-full sm:w-72">
        <label htmlFor="catalog-search" className="sr-only">
          Buscar nombre, color o tamaño
        </label>
        <input
          id="catalog-search"
          name="query"
          type="search"
          autoComplete="off"
          placeholder="Buscar nombre, color o tamaño"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="catalog-include-archived"
          className="flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium"
        >
          <input
            id="catalog-include-archived"
            name="includeArchived"
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => onIncludeArchivedChange(event.target.checked)}
            className="size-4 accent-primary"
          />
          Mostrar archivados
        </label>
        <div className="flex items-center gap-2">
          <label htmlFor="catalog-page-size" className="text-sm font-medium text-muted-foreground">
            Productos por página
          </label>
          <select
            id="catalog-page-size"
            name="pageSize"
            value={String(pageSize)}
            onChange={(event) => {
              const next = parseCatalogPageSize(event.target.value);
              if (next !== null) {
                onPageSizeChange(next);
              }
            }}
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {CATALOG_PAGE_SIZES.map((size) => (
              <option key={size} value={String(size)}>
                {size}
              </option>
            ))}
          </select>
        </div>
      </div>
    </form>
  );
}
