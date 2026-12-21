"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { archiveCustomer, customerConflictMessage } from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

const UNCERTAIN_ARCHIVE_MESSAGE =
  "No pudimos confirmar si el cliente quedó archivado. Reintentá; la operación es segura de repetir.";

export function CustomerArchiveAction({
  customerId,
  onArchived,
  onNotFound,
  disabled,
}: {
  customerId: string;
  onArchived: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);

  async function handleArchive() {
    if (submitting || disabled) {
      return;
    }
    if (!API_BASE) {
      setUncertain(false);
      setError("No pudimos archivar el cliente. Intentá nuevamente.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await archiveCustomer(API_BASE, customerId);
    setSubmitting(false);
    if (result.ok) {
      setUncertain(false);
      setConfirming(false);
      onArchived();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (result.failure.kind === "forbidden") {
      setUncertain(false);
      setError("No tenés permiso para archivar clientes.");
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setUncertain(false);
      setError("Revisá los datos del cliente.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setUncertain(false);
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
          Archivar cliente
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border px-4 py-3" role="group" aria-label="Archivar cliente">
      <p className="text-sm">¿Archivar este cliente?</p>
      {uncertain ? (
        <CatalogFormAlert message={UNCERTAIN_ARCHIVE_MESSAGE} />
      ) : error ? (
        <CatalogFormAlert message={error} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="destructive"
          className="min-h-10"
          disabled={submitting || disabled}
          onClick={() => {
            void handleArchive();
          }}
        >
          {submitting ? "Archivando…" : uncertain ? "Reintentar" : "Confirmar archivo"}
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
              onArchived();
            }
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
