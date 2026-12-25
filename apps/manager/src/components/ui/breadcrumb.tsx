import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Breadcrumb({ className, ...props }: ComponentProps<"nav">) {
  return (
    <nav
      aria-label="Ruta de navegación"
      className={cn("max-w-full min-w-0 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export function BreadcrumbList({ className, ...props }: ComponentProps<"ol">) {
  return <ol className={cn("flex min-w-0 items-center gap-0.5", className)} {...props} />;
}

export function BreadcrumbItem({ className, ...props }: ComponentProps<"li">) {
  return <li className={cn("flex min-w-0 items-center", className)} {...props} />;
}

export function BreadcrumbPage({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-current="page"
      className={cn(
        "flex h-7 min-w-0 items-center gap-1.5 px-1.5 font-medium text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function BreadcrumbSeparator({ className, ...props }: ComponentProps<"li">) {
  return (
    <li
      role="presentation"
      aria-hidden="true"
      className={cn("shrink-0 select-none", className)}
      {...props}
    >
      /
    </li>
  );
}
