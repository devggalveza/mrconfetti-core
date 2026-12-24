import { Button } from "@/components/ui/button";

export function CatalogListPagination({
  page,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
}: {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <nav
      aria-label="Paginación del catálogo"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!hasPrevious}
        onClick={onPrevious}
      >
        Anterior
      </Button>
      <span className="text-sm font-medium tabular-nums" aria-live="polite">
        Página {page}
      </span>
      <Button type="button" variant="outline" size="sm" disabled={!hasNext} onClick={onNext}>
        Siguiente
      </Button>
    </nav>
  );
}
