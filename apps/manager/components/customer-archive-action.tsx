"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { archiveCustomer, customerConflictMessage } from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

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

  async function handleArchive() {
    if (submitting || disabled) {
      return;
    }
    if (!API_BASE) {
      setError("No pudimos archivar el cliente. Intentá nuevamente.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await archiveCustomer(API_BASE, customerId);
    setSubmitting(false);
    if (result.ok) {
      setConfirming(false);
      onArchived();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError("No tenés permiso para archivar clientes.");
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
    setError("No pudimos archivar el cliente. Intentá nuevamente.");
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
      {error ? <CatalogFormAlert message={error} /> : null}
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
          {submitting ? "Archivando…" : "Confirmar archivo"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-10"
          disabled={submitting}
          onClick={() => {
            setConfirming(false);
            setError(null);
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
