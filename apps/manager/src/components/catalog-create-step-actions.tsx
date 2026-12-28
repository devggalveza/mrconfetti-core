import { Button } from "@/components/ui/button";

export function CatalogCreateActions({
  status,
  submitting = false,
  continueDisabled = false,
  continueLabel = "Continuar",
  pendingLabel = "Guardando…",
  onCancel,
  onPrevious,
  onContinue,
}: {
  status: string;
  submitting?: boolean;
  continueDisabled?: boolean;
  continueLabel?: string;
  pendingLabel?: string;
  onCancel: () => void;
  onPrevious?: () => void;
  onContinue: () => void;
}) {
  return (
    <div
      data-slot="form-action-bar"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={submitting}
        onClick={onCancel}
      >
        Cancelar
      </Button>
      <div className="ml-auto flex flex-wrap justify-end gap-2">
        {onPrevious ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={submitting}
            onClick={onPrevious}
          >
            Anterior
          </Button>
        ) : null}
        <Button
          type="button"
          className="min-h-11"
          disabled={submitting || continueDisabled}
          onClick={onContinue}
        >
          {submitting ? pendingLabel : continueLabel}
        </Button>
      </div>
      <p className="sr-only">{status}</p>
    </div>
  );
}
