import { Skeleton } from "@/components/ui/skeleton";

export function CatalogListSkeleton({
  rows = 5,
  canManage,
}: {
  rows?: number;
  canManage: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando catálogo"
      className="space-y-3"
    >
      <span className="sr-only">Cargando catálogo…</span>
      <div aria-hidden="true" className="space-y-3">
        <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-3">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="ml-auto h-4 w-12" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-16" />
          {canManage ? <Skeleton className="h-4 w-14" /> : null}
        </div>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-3 py-3">
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-5 w-16 rounded-full" />
            {canManage ? <Skeleton className="h-8 w-16" /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
