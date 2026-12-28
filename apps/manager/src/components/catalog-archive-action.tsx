import { useNavigate } from "@tanstack/react-router";
import { Archive, ArchiveRestore } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { ConfirmModal, ModalTrigger } from "@/components/ui/modal";
import {
  archiveCatalogPresentation,
  archiveCatalogProduct,
  archiveCatalogVariant,
  catalogConflictCopy,
  unarchiveCatalogPresentation,
  unarchiveCatalogProduct,
  unarchiveCatalogVariant,
  type CatalogResult,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

export type CatalogArchiveTarget = "product" | "variant" | "presentation";

const TARGET_COPY: Record<
  CatalogArchiveTarget,
  {
    archiveButton: string;
    unarchiveButton: string;
    archiveQuestion: string;
    archiveEffect: string;
    unarchiveEffect: string;
    unarchiveQuestion: string;
    archiveForbidden: string;
    unarchiveForbidden: string;
    archiveUncertain: string;
    unarchiveUncertain: string;
  }
> = {
  product: {
    archiveButton: "Archivar producto",
    unarchiveButton: "Desarchivar producto",
    archiveQuestion: "¿Archivar este producto?",
    archiveEffect:
      "Quedará de solo lectura junto con sus variantes y presentaciones. Podés desarchivarlo después.",
    unarchiveEffect: "Vas a poder editarlo de nuevo.",
    unarchiveQuestion: "¿Desarchivar este producto?",
    archiveForbidden: "No tenés permiso para archivar productos.",
    unarchiveForbidden: "No tenés permiso para desarchivar productos.",
    archiveUncertain:
      "No pudimos confirmar si el producto quedó archivado. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si el producto quedó desarchivado. Reintentá; la operación es segura de repetir.",
  },
  variant: {
    archiveButton: "Archivar variante",
    unarchiveButton: "Desarchivar variante",
    archiveQuestion: "¿Archivar esta variante?",
    archiveEffect:
      "Quedará de solo lectura junto con sus presentaciones. Podés desarchivarla después.",
    unarchiveEffect: "Vas a poder editarla de nuevo.",
    unarchiveQuestion: "¿Desarchivar esta variante?",
    archiveForbidden: "No tenés permiso para archivar variantes.",
    unarchiveForbidden: "No tenés permiso para desarchivar variantes.",
    archiveUncertain:
      "No pudimos confirmar si la variante quedó archivada. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si la variante quedó desarchivada. Reintentá; la operación es segura de repetir.",
  },
  presentation: {
    archiveButton: "Archivar presentación",
    unarchiveButton: "Desarchivar presentación",
    archiveQuestion: "¿Archivar esta presentación?",
    archiveEffect: "Quedará de solo lectura. Podés desarchivarla después.",
    unarchiveEffect: "Vas a poder editarla de nuevo.",
    unarchiveQuestion: "¿Desarchivar esta presentación?",
    archiveForbidden: "No tenés permiso para archivar presentaciones.",
    unarchiveForbidden: "No tenés permiso para desarchivar presentaciones.",
    archiveUncertain:
      "No pudimos confirmar si la presentación quedó archivada. Reintentá; la operación es segura de repetir.",
    unarchiveUncertain:
      "No pudimos confirmar si la presentación quedó desarchivada. Reintentá; la operación es segura de repetir.",
  },
};

export function CatalogArchiveAction({
  target,
  id,
  archived,
  disabled,
  iconOnly = false,
  trigger,
  onChanged,
  onNotFound,
}: {
  target: CatalogArchiveTarget;
  id: string;
  archived: boolean;
  disabled: boolean;
  iconOnly?: boolean;
  trigger?: (controls: {
    open: () => void;
    disabled: boolean;
    submitting: boolean;
  }) => ReactNode;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const copy = TARGET_COPY[target];
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const locked = submitting || disabled;
  const triggerLabel = archived ? copy.unarchiveButton : copy.archiveButton;
  const question = archived ? copy.unarchiveQuestion : copy.archiveQuestion;
  const forbidden = archived ? copy.unarchiveForbidden : copy.archiveForbidden;
  const uncertainCopy = archived ? copy.unarchiveUncertain : copy.archiveUncertain;
  const confirmLabel = archived ? "Confirmar desarchivo" : "Confirmar archivo";
  const pendingLabel = archived ? "Desarchivando…" : "Archivando…";

  async function runAction(): Promise<CatalogResult<unknown>> {
    const base = API_BASE ?? "";
    if (target === "product") {
      return archived ? unarchiveCatalogProduct(base, id) : archiveCatalogProduct(base, id);
    }
    if (target === "variant") {
      return archived ? unarchiveCatalogVariant(base, id) : archiveCatalogVariant(base, id);
    }
    return archived ? unarchiveCatalogPresentation(base, id) : archiveCatalogPresentation(base, id);
  }

  async function handleConfirm() {
    if (submitting || disabled) {
      return;
    }
    if (!API_BASE) {
      setUncertain(false);
      setError("No pudimos actualizar el catálogo. Intentá nuevamente.");
      return;
    }
    setError(null);
    setUncertain(false);
    setSubmitting(true);
    const result = await runAction();
    setSubmitting(false);
    if (result.ok) {
      setConfirming(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError(forbidden);
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá los datos del catálogo.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setError(catalogConflictCopy(result.failure.message));
      return;
    }
    setUncertain(true);
  }

  function handleClose() {
    const wasUncertain = uncertain;
    setConfirming(false);
    setError(null);
    setUncertain(false);
    if (wasUncertain) {
      onChanged();
    }
  }

  function openConfirm() {
    if (locked) {
      return;
    }
    setError(null);
    setUncertain(false);
    setConfirming(true);
  }

  return (
    <>
      {trigger === undefined ? (
        <ModalTrigger
          label={triggerLabel}
          icon={archived ? ArchiveRestore : Archive}
          iconOnly={iconOnly && !archived}
          disabled={disabled}
          onClick={openConfirm}
        />
      ) : (
        trigger({ open: openConfirm, disabled: locked, submitting })
      )}
      <ConfirmModal
        open={confirming}
        title={question}
        description={archived ? copy.unarchiveEffect : copy.archiveEffect}
        submitting={submitting}
        onClose={handleClose}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="min-h-10"
              disabled={submitting}
              onClick={handleClose}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={archived ? "default" : "destructive"}
              className="min-h-10"
              disabled={locked}
              onClick={() => {
                void handleConfirm();
              }}
            >
              {submitting ? pendingLabel : uncertain ? "Reintentar" : confirmLabel}
            </Button>
          </>
        }
      >
        {uncertain ? (
          <CatalogFormAlert message={uncertainCopy} />
        ) : error ? (
          <CatalogFormAlert message={error} />
        ) : null}
      </ConfirmModal>
    </>
  );
}
