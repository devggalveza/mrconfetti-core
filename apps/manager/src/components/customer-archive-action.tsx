import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import {
  archiveCustomer,
  customerConflictMessage,
  unarchiveCustomer,
} from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

const ACTION_COPY = {
  archive: {
    trigger: "Archivar cliente",
    question: "¿Archivar este cliente?",
    confirm: "Confirmar archivo",
    pending: "Archivando…",
    forbidden: "No tenés permiso para archivar clientes.",
    unavailable: "No pudimos archivar el cliente. Intentá nuevamente.",
    uncertain:
      "No pudimos confirmar si el cliente quedó archivado. Reintentá; la operación es segura de repetir.",
  },
  unarchive: {
    trigger: "Desarchivar cliente",
    question: "¿Desarchivar este cliente?",
    confirm: "Confirmar desarchivo",
    pending: "Desarchivando…",
    forbidden: "No tenés permiso para desarchivar clientes.",
    unavailable: "No pudimos desarchivar el cliente. Intentá nuevamente.",
    uncertain:
      "No pudimos confirmar si el cliente quedó desarchivado. Reintentá; la operación es segura de repetir.",
  },
};

export function CustomerArchiveAction({
  customerId,
  archived,
  onChanged,
  onNotFound,
  disabled,
}: {
  customerId: string;
  archived: boolean;
  onChanged: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  const navigate = useNavigate();
  const copy = archived ? ACTION_COPY.unarchive : ACTION_COPY.archive;
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const locked = submitting || disabled;

  async function handleConfirm() {
    if (submitting || disabled) {
      return;
    }
    if (!API_BASE) {
      setUncertain(false);
      setError(copy.unavailable);
      return;
    }
    setError(null);
    setUncertain(false);
    setSubmitting(true);
    const result = archived
      ? await unarchiveCustomer(API_BASE, customerId)
      : await archiveCustomer(API_BASE, customerId);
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
      setError(copy.forbidden);
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá los datos del cliente.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setError(customerConflictMessage(result.failure.message));
      return;
    }
    setUncertain(true);
  }

  if (!confirming) {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-10"
          disabled={disabled}
          onClick={() => {
            setError(null);
            setUncertain(false);
            setConfirming(true);
          }}
        >
          {copy.trigger}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border px-4 py-3" role="group" aria-label={copy.trigger}>
      <p className="text-sm">{copy.question}</p>
      {uncertain ? (
        <CatalogFormAlert message={copy.uncertain} />
      ) : error ? (
        <CatalogFormAlert message={error} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={archived ? "default" : "destructive"}
          className="min-h-10"
          disabled={locked}
          onClick={() => {
            void handleConfirm();
          }}
        >
          {submitting ? copy.pending : uncertain ? "Reintentar" : copy.confirm}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-10"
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
