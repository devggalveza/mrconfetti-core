import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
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
  onChanged,
  onNotFound,
}: {
  target: CatalogArchiveTarget;
  id: string;
  archived: boolean;
  disabled: boolean;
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
      return archived
        ? unarchiveCatalogProduct(base, id)
        : archiveCatalogProduct(base, id);
    }
    if (target === "variant") {
      return archived ? unarchiveCatalogVariant(base, id) : archiveCatalogVariant(base, id);
    }
    return archived
      ? unarchiveCatalogPresentation(base, id)
      : archiveCatalogPresentation(base, id);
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

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => {
          setError(null);
          setUncertain(false);
          setConfirming(true);
        }}
      >
        {triggerLabel}
      </Button>
    );
  }

  return (
    <div
      role="group"
      aria-label={triggerLabel}
      className="space-y-3 rounded-xl border px-4 py-3"
    >
      <p className="text-sm">{question}</p>
      {uncertain ? (
        <CatalogFormAlert message={uncertainCopy} />
      ) : error ? (
        <CatalogFormAlert message={error} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={archived ? "default" : "destructive"}
          size="sm"
          disabled={locked}
          onClick={() => {
            void handleConfirm();
          }}
        >
          {submitting ? pendingLabel : uncertain ? "Reintentar" : confirmLabel}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={submitting}
          onClick={() => {
            const wasUncertain = uncertain;
            setConfirming(false);
            setError(null);
            setUncertain(false);
            if (wasUncertain) {
              onChanged();
            }
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
