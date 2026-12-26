import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const BACKDROP_CLASS =
  "fixed inset-0 z-40 bg-black/50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none";

const POPUP_CLASS =
  "fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-card p-5 text-card-foreground shadow-lg outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none sm:p-6";

export function FormModal({
  open,
  title,
  description,
  submitting = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  submitting?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !submitting) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP_CLASS} />
        <Dialog.Popup className={cn(POPUP_CLASS, "max-w-lg")}>
          <div className="space-y-1 pr-10">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="text-sm break-words text-muted-foreground">
              {description}
            </Dialog.Description>
          </div>
          <div className="mt-6">{children}</div>
          <Dialog.Close
            disabled={submitting}
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar"
                className="absolute top-4 right-4 text-muted-foreground"
              />
            }
          >
            <X aria-hidden="true" />
          </Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function FormModalActions({
  submitLabel,
  pendingLabel,
  submitting = false,
  disabled = false,
  onCancel,
}: {
  submitLabel: string;
  pendingLabel?: string;
  submitting?: boolean;
  disabled?: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-1">
      <Button
        type="button"
        variant="outline"
        className="min-h-10"
        disabled={submitting}
        onClick={onCancel}
      >
        Cancelar
      </Button>
      <Button type="submit" className="min-h-10" disabled={submitting || disabled}>
        {submitting ? (pendingLabel ?? submitLabel) : submitLabel}
      </Button>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  submitting,
  onClose,
  children,
  actions,
}: {
  open: boolean;
  title: string;
  description: string;
  submitting: boolean;
  onClose: () => void;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !submitting) {
          onClose();
        }
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP_CLASS} />
        <AlertDialog.Popup className={cn(POPUP_CLASS, "max-w-md space-y-4")}>
          <div className="space-y-1">
            <AlertDialog.Title className="text-lg font-semibold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              {description}
            </AlertDialog.Description>
          </div>
          {children}
          <div className="flex flex-wrap justify-end gap-2 pt-1">{actions}</div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function ModalTrigger({
  label,
  icon: Icon,
  iconOnly = false,
  variant = "outline",
  size = "sm",
  disabled = false,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  iconOnly?: boolean;
  variant?: "default" | "outline" | "ghost";
  size?: "sm" | "default";
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant={iconOnly ? "ghost" : variant}
      size={iconOnly ? "icon" : size}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      aria-haspopup="dialog"
      disabled={disabled}
      focusableWhenDisabled
      onClick={onClick}
      className={cn(
        "data-disabled:cursor-not-allowed data-disabled:opacity-50",
        iconOnly && "text-muted-foreground",
      )}
    >
      <Icon aria-hidden="true" />
      {iconOnly ? null : label}
    </Button>
  );
}
