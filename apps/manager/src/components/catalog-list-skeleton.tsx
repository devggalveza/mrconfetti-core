import { DataTableCell } from "@/components/data-table";
import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_BLOCK = "bg-muted-foreground/25";

export function CatalogListSkeleton({
  rows = 5,
  canManage,
}: {
  rows?: number;
  canManage: boolean;
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, index) => (
        <tr key={index} aria-hidden="true">
          <DataTableCell className="font-medium text-foreground">
            <div className="flex items-center gap-3">
              <Skeleton className={`size-8 shrink-0 rounded-md ${SKELETON_BLOCK}`} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <Skeleton className={`h-5 w-full max-w-40 ${SKELETON_BLOCK}`} />
                <Skeleton className={`h-4 w-24 ${SKELETON_BLOCK}`} />
              </div>
            </div>
          </DataTableCell>
          <DataTableCell className="text-center">
            <div className="flex justify-center">
              <Skeleton className={`h-4 w-10 ${SKELETON_BLOCK}`} />
            </div>
          </DataTableCell>
          <DataTableCell className="text-center">
            <div className="flex justify-center">
              <Skeleton className={`h-4 w-10 ${SKELETON_BLOCK}`} />
            </div>
          </DataTableCell>
          <DataTableCell className="text-center">
            <div className="flex justify-center">
              <Skeleton className={`h-5 w-16 rounded-full ${SKELETON_BLOCK}`} />
            </div>
          </DataTableCell>
          {canManage ? (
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
