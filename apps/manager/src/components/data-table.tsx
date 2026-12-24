import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type DataTableColumn = {
  label: string;
  align?: "start" | "end";
  className?: string;
};

export function DataTable({
  label,
  columns,
  className,
  children,
}: {
  label: string;
  columns: DataTableColumn[];
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <table className={cn("w-full text-left text-sm", className)}>
        <thead className="bg-muted text-xs text-foreground">
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={cn(
                  "px-3 py-3 font-medium whitespace-nowrap first:rounded-l-lg last:rounded-r-lg",
                  column.align === "end" && "text-right",
                  column.className,
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

export function DataTableCell({
  align = "start",
  className,
  children,
}: {
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  return (
    <td
      className={cn(
        "px-3 py-3.5 text-muted-foreground",
        align === "end" && "text-right tabular-nums",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function DataTableTitle({
  icon,
  className,
  iconClassName,
  children,
}: {
  icon: ReactNode;
  className?: string;
  iconClassName?: string;
  children: ReactNode;
}) {
  return (
    <th scope="row" className={cn("px-3 py-3.5 font-medium text-foreground", className)}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4",
            iconClassName,
          )}
        >
          {icon}
        </span>
        {children}
      </div>
    </th>
  );
}
