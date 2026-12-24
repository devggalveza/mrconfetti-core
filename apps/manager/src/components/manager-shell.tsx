import { Dialog } from "@base-ui/react/dialog";
import {
  Boxes,
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Tag,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/logout-button";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageContainer } from "@/components/page-container";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Catálogo", href: "/catalogo", capability: "catalog:read", icon: Tag },
  { label: "Inventario", href: "/inventario", capability: "stock:read", icon: Boxes },
  { label: "Clientes", href: "/clientes", capability: "customers:manage", icon: Users },
] as const;

const ROLE_LABELS = {
  administration: "Administración",
  sales: "Atención y ventas",
  fulfillment: "Preparación y despacho",
} as const;

const LINK_CLASS =
  "manager-sidebar-item group flex min-h-9 items-center gap-3 rounded-md px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring";
const ACTIVE_LINK_CLASS = "bg-sidebar-primary text-sidebar-primary-foreground";
const IDLE_LINK_CLASS = "text-sidebar-foreground";
const ICON_CLASS = "size-4 shrink-0 transition-colors";
const DESKTOP_QUERY = "(min-width: 64rem)";

function SidebarContent({
  onNavigate,
  onHide,
}: {
  onNavigate?: () => void;
  onHide?: () => void;
}) {
  const profile = useStaffProfile();
  const pathname = useLocation({ select: (location) => location.pathname });
  const visibleItems = NAV_ITEMS.filter((item) => profile.capabilities.includes(item.capability));
  const profileActive = pathname === "/perfil";
  const roleSummary = profile.roles.map((role) => ROLE_LABELS[role]).join(" · ");
  const profileLabel = roleSummary ? `Mi perfil, ${roleSummary}` : "Mi perfil";

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-3 text-sidebar-foreground">
      <div className={cn("flex items-center justify-between gap-2", onHide ? null : "pr-10")}>
        <Link
          to="/"
          activeOptions={{ exact: true }}
          onClick={onNavigate}
          className="flex min-h-9 min-w-0 items-center gap-2.5 rounded-md px-4 text-base font-semibold tracking-tight text-sidebar-accent-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring"
        >
          <img
            src="/logo-variante-1.png"
            alt=""
            aria-hidden="true"
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-md object-cover"
          />
          <span className="truncate">MrConfetti</span>
        </Link>
        {onHide ? (
          <Button
            id="manager-sidebar-hide"
            type="button"
            variant="ghost"
            size="icon"
            title="Ocultar menú lateral"
            aria-label="Ocultar menú lateral"
            aria-controls="manager-sidebar"
            aria-expanded={true}
            onClick={onHide}
            className="manager-sidebar-item shrink-0 rounded-md text-muted-foreground"
          >
            <PanelLeftClose aria-hidden="true" className="size-4" />
          </Button>
        ) : null}
      </div>
      {visibleItems.length > 0 ? (
        <nav aria-label="Navegación principal" className="space-y-1">
          <p className="px-4 pb-1 text-xs font-medium text-muted-foreground">Menú principal</p>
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
                <Icon
                  aria-hidden="true"
                  className={cn(
                    ICON_CLASS,
                    active ? "text-sidebar-primary-foreground" : "text-muted-foreground",
                  )}
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
      <div className="mt-auto space-y-1">
        <LogoutButton
          variant="ghost"
          className="manager-sidebar-item h-9 min-h-9 w-full justify-start gap-3 rounded-md border-0 px-4 py-0 text-sm font-medium text-sidebar-foreground focus-visible:ring-sidebar-ring"
        />
        <Link
          to="/perfil"
          onClick={onNavigate}
          aria-label={profileLabel}
          aria-current={profileActive ? "page" : undefined}
          className={cn(
            "manager-sidebar-item group flex min-h-9 items-center gap-3 rounded-md px-4 py-1 outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring",
            profileActive ? ACTIVE_LINK_CLASS : IDLE_LINK_CLASS,
          )}
        >
          <UserRound
            aria-hidden="true"
            className={cn(
              ICON_CLASS,
              profileActive ? "text-sidebar-primary-foreground" : "text-muted-foreground",
            )}
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              className={cn(
                "text-sm leading-5 font-semibold",
                profileActive ? "text-sidebar-primary-foreground" : "text-sidebar-accent-foreground",
              )}
            >
              Mi perfil
            </span>
            {roleSummary ? (
              <span
                className={cn(
                  "text-xs leading-4 break-words whitespace-normal",
                  profileActive ? "text-sidebar-primary-foreground" : "text-muted-foreground",
                )}
              >
                {roleSummary}
              </span>
            ) : null}
          </span>
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 transition-transform group-hover:translate-x-0.5",
              profileActive ? "text-sidebar-primary-foreground" : "text-muted-foreground",
            )}
          />
        </Link>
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
        <Menu aria-hidden="true" className="size-4" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Popup className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar outline-none">
          <Dialog.Title className="sr-only">Menú</Dialog.Title>
          <SidebarContent onNavigate={() => setOpen(false)} />
          <Dialog.Close
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar menú"
                className="manager-sidebar-item absolute top-3 right-3 rounded-md"
              />
            }
          >
            <X aria-hidden="true" className="size-4" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ManagerShell({ children }: { children: ReactNode }) {
  const [desktopOpen, setDesktopOpen] = useState(true);
  const focusTargetRef = useRef<"hide" | "show" | null>(null);

  useEffect(() => {
    const target = focusTargetRef.current;
    if (target === null) {
      return;
    }
    focusTargetRef.current = null;
    const id = target === "show" ? "manager-sidebar-show" : "manager-sidebar-hide";
    document.getElementById(id)?.focus();
  }, [desktopOpen]);

  function handleHide() {
    focusTargetRef.current = "show";
    setDesktopOpen(false);
  }

  function handleShow() {
    focusTargetRef.current = "hide";
    setDesktopOpen(true);
  }

  return (
    <div
      className={cn(
        "manager-sidebar-layout min-h-screen bg-background text-foreground lg:grid",
        desktopOpen ? "lg:grid-cols-[16rem_minmax(0,1fr)]" : "lg:grid-cols-[0rem_minmax(0,1fr)]",
      )}
    >
      <aside
        id="manager-sidebar"
        data-collapsed={desktopOpen ? "false" : "true"}
        aria-hidden={desktopOpen ? undefined : true}
        inert={desktopOpen ? undefined : true}
        className="manager-sidebar sticky top-0 hidden h-screen overflow-hidden lg:block"
      >
        <div className="h-full w-64 border-r border-sidebar-border">
          <SidebarContent onHide={handleHide} />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background px-4 sm:px-6">
          {!desktopOpen ? (
            <Button
              id="manager-sidebar-show"
              type="button"
              variant="ghost"
              size="icon"
              title="Mostrar menú lateral"
              aria-label="Mostrar menú lateral"
              aria-controls="manager-sidebar"
              aria-expanded={false}
              onClick={handleShow}
              className="manager-sidebar-item hidden rounded-md text-muted-foreground lg:inline-flex"
            >
              <PanelLeftOpen aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
          <MobileNavigation />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <PageContainer>{children}</PageContainer>
      </div>
    </div>
  );
}
