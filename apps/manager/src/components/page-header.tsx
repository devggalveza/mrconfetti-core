import type { ReactNode } from "react";
import { Breadcrumb, type BreadcrumbEntry } from "@/components/breadcrumb";
import { BreadcrumbPlacement } from "@/components/breadcrumb-slot";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  titleId,
  breadcrumb,
  badge,
  actions,
  align = "left",
  className,
}: {
  title: ReactNode;
  description: string;
  titleId?: string;
  breadcrumb: BreadcrumbEntry[];
  badge?: ReactNode;
  actions?: ReactNode;
  align?: "left" | "center";
  className?: string;
}) {
  const centered = align === "center";
  return (
    <div
      className={cn(
        "min-w-0 space-y-2",
        centered ? "flex flex-col items-center text-center" : null,
        className,
      )}
    >
      <BreadcrumbPlacement>
        <Breadcrumb items={breadcrumb} />
      </BreadcrumbPlacement>
      <div
        className={cn(
          "flex w-full min-w-0 flex-wrap items-start justify-between gap-3",
          centered ? "flex-col items-center" : null,
        )}
      >
        <div className={cn("min-w-0 space-y-1", centered ? "flex flex-col items-center" : null)}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              id={titleId}
              className="min-w-0 text-2xl font-semibold tracking-tight break-words [overflow-wrap:anywhere] sm:text-3xl"
            >
              {title}
            </h1>
            {badge}
          </div>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
