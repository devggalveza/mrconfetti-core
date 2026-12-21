"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/logout-button";
import { useStaffProfile } from "@/components/manager-access-guard";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Catálogo", href: "/catalogo", capability: "catalog:read" },
  { label: "Inventario", href: "/inventario", capability: "stock:read" },
  { label: "Clientes", href: "/clientes", capability: "customers:manage" },
] as const;

export function ManagerShell({ children }: { children: ReactNode }) {
  const profile = useStaffProfile();
  const pathname = usePathname();
  const visibleItems = NAV_ITEMS.filter((item) => profile.capabilities.includes(item.capability));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" className="text-base font-semibold tracking-tight">
            MrConfetti Manager
          </Link>
          <nav aria-label="Navegación principal" className="flex flex-wrap items-center gap-1">
            {visibleItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Link
              href="/perfil"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Mi perfil
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 py-8">{children}</div>
    </div>
  );
}
