import { Dialog } from "@base-ui/react/dialog";
import { Boxes, CircleUser, Menu, PartyPopper, Tag, Users, X } from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/logout-button";
import { useStaffProfile } from "@/components/manager-access-guard";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Catálogo", href: "/catalogo", capability: "catalog:read", icon: Tag },
  { label: "Inventario", href: "/inventario", capability: "stock:read", icon: Boxes },
  { label: "Clientes", href: "/clientes", capability: "customers:manage", icon: Users },
] as const;

const LINK_CLASS =
  "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/50";
const ACTIVE_LINK_CLASS = "bg-sidebar-accent text-sidebar-accent-foreground shadow-xs";
const IDLE_LINK_CLASS = "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground";
const DESKTOP_QUERY = "(min-width: 64rem)";

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const profile = useStaffProfile();
  const pathname = useLocation({ select: (location) => location.pathname });
  const visibleItems = NAV_ITEMS.filter((item) => profile.capabilities.includes(item.capability));
  const profileActive = pathname === "/perfil";

  return (
    <div className="flex h-full flex-col gap-8 overflow-y-auto p-5 text-sidebar-foreground">
      <Link
        to="/"
        activeOptions={{ exact: true }}
        onClick={onNavigate}
        className="flex items-center gap-2.5 rounded-lg text-base font-semibold tracking-tight text-sidebar-accent-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/50"
      >
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"
        >
          <PartyPopper className="size-4.5" />
        </span>
        MrConfetti Manager
      </Link>
      {visibleItems.length > 0 ? (
        <nav aria-label="Navegación principal" className="space-y-1">
          <p className="px-3 pb-2 text-xs">Menú principal</p>
          {visibleItems.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                to={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(LINK_CLASS, active ? ACTIVE_LINK_CLASS : IDLE_LINK_CLASS)}
              >
                <Icon aria-hidden="true" className="size-4.5" />
                {label}
              </Link>
            );
          })}
        </nav>
      ) : null}
      <div className="mt-auto space-y-2">
        <Link
          to="/perfil"
          onClick={onNavigate}
          aria-current={profileActive ? "page" : undefined}
          className={cn(LINK_CLASS, profileActive ? ACTIVE_LINK_CLASS : IDLE_LINK_CLASS)}
        >
          <CircleUser aria-hidden="true" className="size-4.5" />
          Mi perfil
        </Link>
        <LogoutButton className="w-full" />
      </div>
    </div>
  );
}

function MobileNavigation() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_QUERY);
    function handleChange(event: MediaQueryListEvent) {
      if (event.matches) {
        setOpen(false);
      }
    }
    desktop.addEventListener("change", handleChange);
    return () => desktop.removeEventListener("change", handleChange);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        render={<Button variant="outline" size="icon-lg" aria-label="Abrir menú" className="lg:hidden" />}
      >
        <Menu aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Popup className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar outline-none">
          <Dialog.Title className="sr-only">Menú</Dialog.Title>
          <SidebarContent onNavigate={() => setOpen(false)} />
          <Dialog.Close
            render={<Button variant="ghost" size="icon-lg" aria-label="Cerrar menú" className="absolute top-4 right-3" />}
          >
            <X aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ManagerShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen border-r border-sidebar-border bg-sidebar lg:block">
        <SidebarContent />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background px-4 sm:px-6">
          <MobileNavigation />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
