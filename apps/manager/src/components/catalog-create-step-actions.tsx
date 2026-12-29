import { Button } from "@/components/ui/button";

export function CatalogCreateActions({
  status,
  submitting = false,
  continueDisabled = false,
  continueLabel = "Continuar",
  pendingLabel = "Guardando…",
  onBack,
  onContinue,
}: {
  status: string;
  submitting?: boolean;
  continueDisabled?: boolean;
  continueLabel?: string;
  pendingLabel?: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <div
      data-slot="form-action-bar"
      className="flex flex-wrap items-center justify-end gap-2"
    >
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={submitting}
        onClick={onBack}
      >
        Atrás
      </Button>
      <Button
        type="button"
        className="min-h-11"
        disabled={submitting || continueDisabled}
        onClick={onContinue}
      >
        {submitting ? pendingLabel : continueLabel}
      </Button>
      <p className="sr-only">{status}</p>
    </div>
  );
}
