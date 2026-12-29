import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  CATALOG_PAGE_SIZES,
  type CatalogPageSize,
  parseCatalogPageSize,
} from "@/components/catalog-list-filters";
import { Button } from "@/components/ui/button";

export function CatalogListPagination({
  page,
  hasPrevious,
  hasNext,
  pageSize,
  onPrevious,
  onNext,
  onPageSizeChange,
  navLabel = "Paginación del catálogo",
  pageSizeLabel = "Productos por página",
  pageSizeId = "catalog-page-size",
}: {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  pageSize: CatalogPageSize;
  onPrevious: () => void;
  onNext: () => void;
  onPageSizeChange: (value: CatalogPageSize) => void;
  navLabel?: string;
  pageSizeLabel?: string;
  pageSizeId?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label={navLabel} className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Anterior"
          disabled={!hasPrevious}
          onClick={onPrevious}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span className="px-1 text-sm font-medium tabular-nums" aria-live="polite">
          Página {page}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Siguiente"
          disabled={!hasNext}
          onClick={onNext}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>
      <div className="flex items-center gap-2">
        <label htmlFor={pageSizeId} className="text-sm text-muted-foreground">
          {pageSizeLabel}
        </label>
        <select
          id={pageSizeId}
          name="pageSize"
          value={String(pageSize)}
          onChange={(event) => {
            const next = parseCatalogPageSize(event.target.value);
            if (next !== null) {
              onPageSizeChange(next);
            }
          }}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {CATALOG_PAGE_SIZES.map((size) => (
            <option key={size} value={String(size)}>
              {size}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
