import { Skeleton } from "@/components/ui/skeleton";

export function CatalogListSkeleton({
  rows = 5,
  canManage,
}: {
  rows?: number;
  canManage: boolean;
}) {
  const rowGrid = canManage
    ? "grid grid-cols-[minmax(0,50%)_repeat(4,minmax(0,1fr))] items-center gap-3"
    : "grid grid-cols-[minmax(0,50%)_repeat(3,minmax(0,1fr))] items-center gap-3";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando catálogo"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <span className="sr-only">Cargando catálogo…</span>
      <div aria-hidden="true" className="divide-y">
        <div className={`${rowGrid} border-b bg-muted/50 px-4 py-3`}>
          <Skeleton className="h-4 w-24" />
          <div className="flex justify-center">
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="flex justify-center">
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="flex justify-center">
            <Skeleton className="h-4 w-14" />
          </div>
          {canManage ? (
            <div className="flex justify-center">
              <Skeleton className="h-4 w-14" />
            </div>
          ) : null}
        </div>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className={`${rowGrid} px-4 py-3.5`}>
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="size-8 shrink-0 rounded-md" />
              <Skeleton className="h-4 flex-1" />
            </div>
            <div className="flex justify-center">
              <Skeleton className="h-4 w-10" />
            </div>
            <div className="flex justify-center">
              <Skeleton className="h-4 w-10" />
            </div>
            <div className="flex justify-center">
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            {canManage ? (
              <div className="flex justify-center">
                <Skeleton className="h-8 w-16" />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
