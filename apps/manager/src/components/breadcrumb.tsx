import { Link } from "@tanstack/react-router";
import { Boxes, FolderTree, House, Tag, Tags, UserRound, Users, type LucideIcon } from "lucide-react";
import { Fragment } from "react";
import {
  Breadcrumb as BreadcrumbRoot,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cn } from "@/lib/utils";

export type BreadcrumbTarget =
  | "/"
  | "/catalogo"
  | "/catalogo/categorias"
  | "/catalogo/etiquetas"
  | "/inventario"
  | "/clientes"
  | "/perfil";

export type BreadcrumbEntry = {
  label: string;
  to?: BreadcrumbTarget;
  hideOnMobile?: boolean;
};

const TARGET_ICONS: Record<BreadcrumbTarget, LucideIcon> = {
  "/": House,
  "/catalogo": Tag,
  "/catalogo/categorias": FolderTree,
  "/catalogo/etiquetas": Tags,
  "/inventario": Boxes,
  "/clientes": Users,
  "/perfil": UserRound,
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
          const Icon = item.to ? TARGET_ICONS[item.to] : null;
          const icon = Icon ? <Icon aria-hidden="true" className="size-4 shrink-0" /> : null;
          const showMobileSeparator =
            index > 0 &&
            item.hideOnMobile !== true &&
            items.slice(0, index).some((entry) => entry.hideOnMobile !== true);
          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 ? (
                <BreadcrumbSeparator
                  className={showMobileSeparator ? undefined : "hidden sm:block"}
                />
              ) : null}
              <BreadcrumbItem
                className={cn(
                  isCurrent ? undefined : "shrink-0",
                  item.hideOnMobile ? "hidden sm:flex" : undefined,
                )}
              >
                {target ? (
                  <Link
                    to={target}
                    activeOptions={{ exact: true }}
                    className="flex h-7 items-center gap-1.5 rounded-md px-1.5 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none"
                  >
                    {icon}
                    <span className={cn(target === "/" && "sr-only sm:not-sr-only")}>
                      {item.label}
                    </span>
                  </Link>
                ) : (
                  <BreadcrumbPage title={item.label}>
                    {icon}
                    <span className="truncate">{item.label}</span>
                  </BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </BreadcrumbRoot>
  );
}
