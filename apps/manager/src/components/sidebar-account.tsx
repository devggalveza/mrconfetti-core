import { Popover } from "@base-ui/react/popover";
import { Link } from "@tanstack/react-router";
import { ChevronRight, MoreVertical, UserRound } from "lucide-react";
import { useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { cn } from "@/lib/utils";

const ACTIVE_LINK_CLASS = "bg-sidebar-active font-semibold text-sidebar-active-foreground";
const IDLE_LINK_CLASS = "text-sidebar-foreground";
const ICON_CLASS = "size-4 shrink-0 transition-colors";

function accountInitials(displayName: string) {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "MP";
}

export function SidebarAccount({
  roleSummary,
  profileLabel,
  profileActive,
  onNavigate,
  displayName,
}: {
  roleSummary: string;
  profileLabel: string;
  profileActive: boolean;
  onNavigate?: () => void;
  displayName?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const name = displayName?.trim() || "Mi perfil";
  const initials = accountInitials(name);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        aria-label={`Opciones de cuenta: ${name}`}
        className="group flex h-9 min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-sidebar-border bg-card px-2.5 text-left text-sm font-medium text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-hover hover:text-sidebar-active-foreground focus-visible:ring-[3px] focus-visible:ring-sidebar-ring motion-reduce:transition-none"
      >
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center rounded-[9999px] bg-primary text-[10px] leading-none font-semibold text-primary-foreground"
        >
          {initials}
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <MoreVertical
          aria-hidden="true"
          className="size-4 shrink-0 text-sidebar-foreground transition-colors group-hover:text-sidebar-active-foreground"
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={8} collisionPadding={8} className="z-[60]">
          <Popover.Popup className="w-60 max-w-[calc(100vw-1rem)] rounded-xl border border-sidebar-border bg-card p-1.5 text-card-foreground shadow-lg outline-none">
            <Popover.Title className="sr-only">Opciones de cuenta</Popover.Title>
            <div className="flex flex-col gap-1">
              <Link
                to="/perfil"
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
                aria-label={profileLabel}
                aria-current={profileActive ? "page" : undefined}
                className={cn(
                  "manager-sidebar-item group flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1 outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring",
                  profileActive ? ACTIVE_LINK_CLASS : IDLE_LINK_CLASS,
                )}
              >
                <UserRound
                  aria-hidden="true"
                  className={cn(
                    ICON_CLASS,
                    profileActive ? "text-sidebar-active-foreground" : "text-sidebar-foreground",
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "text-sm leading-5 font-semibold",
                      profileActive
                        ? "text-sidebar-active-foreground"
                        : "text-sidebar-accent-foreground",
                    )}
                  >
                    Mi perfil
                  </span>
                  {roleSummary ? (
                    <span
                      className={cn(
                        "text-xs leading-4 break-words whitespace-normal",
                        profileActive
                          ? "text-sidebar-active-foreground"
                          : "text-muted-foreground",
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
                    profileActive ? "text-sidebar-active-foreground" : "text-sidebar-foreground",
                  )}
                />
              </Link>
              <LogoutButton
                variant="ghost"
                className="manager-sidebar-item h-9 min-h-9 w-full justify-start gap-2.5 rounded-md border-0 px-2.5 py-0 text-sm font-medium text-sidebar-foreground focus-visible:ring-sidebar-ring"
              />
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
