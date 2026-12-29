import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Archive, ArchiveRestore } from "lucide-react";
import { useState } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/modal";
import {
  classificationMutationFailure,
  invalidateClassificationQueries,
  setClassificationArchived,
  useClassificationMutation,
  type ClassificationTarget,
} from "@/lib/catalog-classification";
import { classificationConflictCopy } from "@/lib/catalog-classification-model";

export function ClassificationArchiveAction({
  target,
  id,
  name,
  archived,
  disabled = false,
}: {
  target: ClassificationTarget;
  id: string;
  name: string;
  archived: boolean;
  disabled?: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const archiveMutation = useClassificationMutation(setClassificationArchived);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const submitting = archiveMutation.isPending;
  const locked = submitting || disabled;
  const targetLabel = target === "category" ? "categoría" : "etiqueta";
  const pluralTarget = target === "category" ? "categorías" : "etiquetas";
  const question = archived
    ? `¿Desarchivar esta ${targetLabel}?`
    : `¿Archivar esta ${targetLabel}?`;
  const effect = archived
    ? `«${name}» volverá a estar disponible para asignar a productos.`
    : target === "category"
      ? `«${name}» dejará de estar disponible para asignar a productos. Podés desarchivarla después.`
      : `«${name}» conserva las asociaciones actuales y deja de estar disponible para nuevos productos. Podés desarchivarla después.`;
  const forbidden = archived
    ? `No tenés permiso para desarchivar ${pluralTarget}.`
    : `No tenés permiso para archivar ${pluralTarget}.`;
  const uncertainCopy = archived
    ? `No pudimos confirmar si la ${targetLabel} quedó desarchivada. Reintentá; la operación es segura de repetir.`
    : `No pudimos confirmar si la ${targetLabel} quedó archivada. Reintentá; la operación es segura de repetir.`;
  const confirmLabel = archived ? "Confirmar desarchivo" : "Confirmar archivo";
  const pendingLabel = archived ? "Desarchivando…" : "Archivando…";

  function openConfirm() {
    if (locked) {
      return;
    }
    setError(null);
    setUncertain(false);
    setConfirming(true);
  }

  function handleClose() {
    const wasUncertain = uncertain;
    setConfirming(false);
    setError(null);
    setUncertain(false);
    if (wasUncertain) {
      void invalidateClassificationQueries(queryClient);
    }
  }

  async function handleConfirm() {
    if (locked) {
      return;
    }
    setError(null);
    setUncertain(false);
    try {
      await archiveMutation.mutateAsync({ target, archived, id });
      setConfirming(false);
    } catch (caught) {
      const failure = classificationMutationFailure(caught);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        setError(forbidden);
        return;
      }
      if (failure.kind === "not-found") {
        setConfirming(false);
        void invalidateClassificationQueries(queryClient);
        return;
      }
      if (failure.kind === "invalid") {
        setError(`Revisá los datos de la ${targetLabel}.`);
        return;
      }
      if (failure.kind === "conflict") {
        setError(classificationConflictCopy(failure.message));
        return;
      }
      setUncertain(true);
    }
  }

  return (
    <>
      {archived ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={`Desarchivar ${name}`}
          title={`Desarchivar ${name}`}
          aria-haspopup="dialog"
          onClick={openConfirm}
        >
          <ArchiveRestore aria-hidden="true" />
          Desarchivar
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Archivar ${name}`}
          title={`Archivar ${name}`}
          aria-haspopup="dialog"
          onClick={openConfirm}
          className="text-muted-foreground"
        >
          <Archive aria-hidden="true" />
        </Button>
      )}
      <ConfirmModal
        open={confirming}
        title={question}
        description={effect}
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
