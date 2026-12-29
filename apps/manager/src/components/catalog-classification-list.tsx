import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  CATALOG_DEFAULT_PAGE_SIZE,
  type CatalogPageSize,
} from "@/components/catalog-list-filters";
import { DataTableCell } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_BLOCK = "bg-muted-foreground/25";

export const CLASSIFICATION_MINIMUM_LOADING_MS = 400;
export const CLASSIFICATION_DEFAULT_SKELETON_ROWS = 5;
export const CLASSIFICATION_FRAMED_LIST_CLASSES =
  "[&_[data-slot=framed-table]]:border-0 [&_[data-slot=framed-table]]:bg-transparent [&_[data-slot=framed-table]>div:first-child]:rounded-xl [&_[data-slot=framed-table]>div:first-child]:border [&_[data-slot=framed-table]>div:first-child]:bg-card [&_[data-slot=framed-table]_thead]:bg-muted/50 [&_[data-slot=framed-table]_thead_th]:font-semibold [&_[data-slot=framed-table]>div:last-child]:border-t-0 [&_[data-slot=framed-table]>div:last-child]:px-0 [&_[data-slot=framed-table]>div:last-child]:pt-4";

export function useClassificationListState() {
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<CatalogPageSize>(CATALOG_DEFAULT_PAGE_SIZE);

  useEffect(() => {
    const nextQuery = queryInput.trim();
    if (nextQuery === query) {
      return;
    }
    const timer = setTimeout(() => {
      setQuery(nextQuery);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [queryInput, query]);

  function handleIncludeArchivedChange(checked: boolean) {
    setIncludeArchived(checked);
    setQuery(queryInput.trim());
    setPage(1);
  }

  function handleClearFilters() {
    setQueryInput("");
    setIncludeArchived(false);
    setQuery("");
    setPage(1);
  }

  function handlePageSizeChange(nextPageSize: CatalogPageSize) {
    if (nextPageSize === pageSize) {
      return;
    }
    setPageSize(nextPageSize);
    setQuery(queryInput.trim());
    setPage(1);
  }

  const filtered = query.length > 0 || includeArchived;
  const hasActiveFilters = filtered || queryInput.trim().length > 0;

  return {
    queryInput,
    query,
    includeArchived,
    page,
    pageSize,
    pendingSearch: queryInput.trim() !== query,
    hasActiveFilters,
    setQueryInput,
    setIncludeArchived: handleIncludeArchivedChange,
    clearFilters: handleClearFilters,
    setPage,
    setPageSize: handlePageSizeChange,
  };
}

export function ClassificationListFilters({
  idPrefix,
  label,
  searchLabel,
  archivedLabel,
  query,
  includeArchived,
  hasActiveFilters,
  action,
  onQueryChange,
  onIncludeArchivedChange,
  onClearFilters,
}: {
  idPrefix: string;
  label: string;
  searchLabel: string;
  archivedLabel: string;
  query: string;
  includeArchived: boolean;
  hasActiveFilters: boolean;
  action?: ReactNode;
  onQueryChange: (value: string) => void;
  onIncludeArchivedChange: (value: boolean) => void;
  onClearFilters: () => void;
}) {
  const searchId = `${idPrefix}-search`;
  const archivedId = `${idPrefix}-include-archived`;

  return (
    <form
      aria-label={label}
      className="space-y-3"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
          <div className="relative w-full sm:w-80">
            <label htmlFor={searchId} className="sr-only">
              {searchLabel}
            </label>
            <input
              id={searchId}
              name="query"
              type="search"
              autoComplete="off"
              placeholder={searchLabel}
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
            htmlFor={archivedId}
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <input
              id={archivedId}
              name="includeArchived"
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => onIncludeArchivedChange(event.target.checked)}
              className="size-4 rounded accent-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            {archivedLabel}
          </label>
          {hasActiveFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClearFilters}>
              Limpiar filtros
            </Button>
          ) : null}
        </div>
        {action ? <div className="flex shrink-0 sm:justify-end">{action}</div> : null}
      </div>
    </form>
  );
}

export function ClassificationListLoadingStatus({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="sr-only"
    >
      <span>{label}…</span>
    </div>
  );
}

export function ClassificationListSkeleton({
  rows,
  columns,
  hasActions,
}: {
  rows: number;
  columns: number;
  hasActions: boolean;
}) {
  const middleColumns = Math.max(0, columns - 1 - (hasActions ? 1 : 0));
  return (
    <>
      {Array.from({ length: rows }, (_, index) => (
        <tr key={index} aria-hidden="true">
          <DataTableCell className="font-medium text-foreground">
            <div className="flex items-center gap-3">
              <Skeleton className={`size-8 shrink-0 rounded-md ${SKELETON_BLOCK}`} />
              <Skeleton className={`h-5 w-full max-w-40 ${SKELETON_BLOCK}`} />
            </div>
          </DataTableCell>
          {Array.from({ length: middleColumns }, (_, columnIndex) => (
            <DataTableCell key={columnIndex} className="text-center">
              <div className="flex justify-center">
                <Skeleton className={`h-4 w-10 ${SKELETON_BLOCK}`} />
              </div>
            </DataTableCell>
          ))}
          {hasActions ? (
            <DataTableCell align="end">
              <div className="flex justify-end">
                <Skeleton className={`h-8 w-16 ${SKELETON_BLOCK}`} />
              </div>
            </DataTableCell>
          ) : null}
        </tr>
      ))}
    </>
  );
}

export function ClassificationListEmptyRow({
  colSpan,
  message,
}: {
  colSpan: number;
  message: string;
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className="px-4 py-10 text-left text-sm text-muted-foreground sm:text-center"
      >
        {message}
      </td>
    </tr>
  );
}
