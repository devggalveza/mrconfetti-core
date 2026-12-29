import { Dialog } from "@base-ui/react/dialog";
import {
  BadgeDollarSign,
  BarChart3,
  Boxes,
  ClipboardList,
  FileText,
  FolderTree,
  Menu,
  PackageSearch,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingCart,
  Tag,
  Tags,
  Truck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BreadcrumbSlotProvider } from "@/components/breadcrumb-slot";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageContainer } from "@/components/page-container";
import { SidebarAccount } from "@/components/sidebar-account";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { label: "Catálogo", href: "/catalogo", capability: "catalog:read", icon: Tag, group: "Productos" },
  { label: "Categorías", href: "/catalogo/categorias", capability: "catalog:read", icon: FolderTree, group: "Productos" },
  { label: "Etiquetas", href: "/catalogo/etiquetas", capability: "catalog:read", icon: Tags, group: "Productos" },
  { label: "Inventario", href: "/inventario", capability: "stock:read", icon: Boxes, group: "Productos" },
  { label: "Clientes", href: "/clientes", capability: "customers:manage", icon: Users, group: "Comercial" },
] as const;

const NAV_PREVIEW_GROUPS = [
  {
    label: "Productos",
    previewItems: [{ label: "Precios", icon: BadgeDollarSign }],
  },
  {
    label: "Comercial",
    previewItems: [
      { label: "Cotizaciones", icon: FileText },
      { label: "Pedidos", icon: ClipboardList },
      { label: "Ventas", icon: ShoppingCart },
    ],
  },
  {
    label: "Abastecimiento",
    previewItems: [
      { label: "Compras", icon: PackageSearch },
      { label: "Proveedores", icon: Truck },
    ],
  },
  {
    label: "Administración",
    previewItems: [
      { label: "Personal", icon: UserCog },
      { label: "Reportes", icon: BarChart3 },
      { label: "Configuración", icon: Settings },
    ],
  },
] as const;

const SHOW_PREVIEW_NAV = import.meta.env.DEV;

const ROLE_LABELS = {
  administration: "Administración",
  sales: "Atención y ventas",
  fulfillment: "Preparación y despacho",
} as const;

const LINK_CLASS =
  "manager-sidebar-item group flex h-9 min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring";
const ACTIVE_LINK_CLASS = "bg-sidebar-active font-semibold text-sidebar-active-foreground";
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
  const activeHref = visibleItems
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .map((item) => item.href)
    .sort((first, second) => second.length - first.length)[0];
  const profileActive = pathname === "/perfil";
  const roleSummary = profile.roles.map((role) => ROLE_LABELS[role]).join(" · ");
  const profileLabel = roleSummary ? `Mi perfil, ${roleSummary}` : "Mi perfil";

  function renderLink({ href, label, icon: Icon }: (typeof NAV_ITEMS)[number]) {
    const active = href === activeHref;
    return (
      <Link
        key={href}
        to={href}
        activeOptions={{ exact: true }}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(LINK_CLASS, active ? ACTIVE_LINK_CLASS : IDLE_LINK_CLASS)}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            ICON_CLASS,
            active ? "text-sidebar-active-foreground" : "text-sidebar-foreground",
          )}
        />
        <span className="truncate">{label}</span>
      </Link>
    );
  }

  return (
    <div className="flex h-full flex-col gap-7 overflow-hidden px-2.5 pt-5 pb-3 text-sidebar-foreground">
      <div className={cn("flex shrink-0 items-center justify-between gap-2", onHide ? null : "pr-10")}>
        <Link
          to="/"
          activeOptions={{ exact: true }}
          onClick={onNavigate}
          className="flex h-9 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-base font-medium tracking-tight text-sidebar-accent-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring"
        >
          <img
            src="/logo-variante-1.png"
            alt=""
            aria-hidden="true"
            width={24}
            height={24}
            className="size-6 shrink-0 rounded-[5px] object-cover"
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
            className="manager-sidebar-item shrink-0 rounded-md text-sidebar-foreground"
          >
            <PanelLeftClose aria-hidden="true" className="size-4" />
          </Button>
        ) : null}
      </div>
      {visibleItems.length > 0 ? (
        <nav aria-label="Navegación principal" className="min-h-0 flex-1 overflow-y-auto">
          {SHOW_PREVIEW_NAV ? (
            <div className="space-y-4">
              {NAV_PREVIEW_GROUPS.map((group) => (
                <div key={group.label} className="space-y-0.5">
                  <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
                  {visibleItems.filter((item) => item.group === group.label).map(renderLink)}
                  {group.previewItems.map(({ label, icon: Icon }) => (
                    <span
                      key={label}
                      aria-disabled="true"
                      className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-sidebar-foreground opacity-60"
                    >
                      <Icon aria-hidden="true" className={ICON_CLASS} />
                      <span className="truncate">{label}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">Menú principal</p>
              {visibleItems.map(renderLink)}
            </div>
          )}
        </nav>
      ) : null}
      <div className="mt-auto shrink-0">
        <SidebarAccount
          roleSummary={roleSummary}
          profileLabel={profileLabel}
          profileActive={profileActive}
          onNavigate={onNavigate}
        />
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
        render={<Button variant="ghost" size="icon" aria-label="Abrir menú" className="lg:hidden" />}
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
                className="manager-sidebar-item absolute top-5 right-2.5 rounded-md"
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
  const [breadcrumbElement, setBreadcrumbElement] = useState<HTMLElement | null>(null);
  const breadcrumbSlot = useMemo(() => ({ element: breadcrumbElement }), [breadcrumbElement]);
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
        <div className="h-full w-64 border-r border-sidebar-border bg-sidebar">
          <SidebarContent onHide={handleHide} />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b bg-background px-3 sm:px-4">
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
          <div ref={setBreadcrumbElement} data-slot="navbar-breadcrumb" className="flex min-w-0 flex-1" />
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </header>
        <BreadcrumbSlotProvider value={breadcrumbSlot}>
          <PageContainer>{children}</PageContainer>
        </BreadcrumbSlotProvider>
      </div>
    </div>
  );
}
