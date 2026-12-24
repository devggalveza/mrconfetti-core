import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import {
  Breadcrumb as BreadcrumbRoot,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cn } from "@/lib/utils";

export type BreadcrumbTarget = "/" | "/catalogo" | "/inventario" | "/clientes" | "/perfil";

export type BreadcrumbEntry = {
  label: string;
  to?: BreadcrumbTarget;
};

export function Breadcrumb({
  items,
  className,
}: {
  items: BreadcrumbEntry[];
  className?: string;
}) {
  return (
    <BreadcrumbRoot className={className}>
      <BreadcrumbList>
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1 || item.to === undefined;
          const target = isCurrent ? undefined : item.to;
          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 ? <BreadcrumbSeparator /> : null}
              <BreadcrumbItem>
                {target ? (
                  <Link
                    to={target}
                    activeOptions={{ exact: true }}
                    className={cn(
                      "min-w-0 cursor-pointer rounded-sm break-words [overflow-wrap:anywhere] underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    )}
                  >
                    {item.label}
                  </Link>
                ) : (
                  <BreadcrumbPage>{item.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </BreadcrumbRoot>
  );
}
