import { Info, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_GRID_CLASS, FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { FormModal, FormModalActions, ModalTrigger } from "@/components/ui/modal";
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import {
  CATALOG_DRAFT_PRESENTATION_STOCK_NOTE,
  catalogDraftPresentationLabel,
  hasCatalogDraftPresentationConflict,
  parseCatalogDraftPresentationInput,
  type CatalogDraftPresentation,
} from "@/lib/catalog-draft-presentations";
import type { CatalogPackagingType } from "@/lib/catalog-api";

export type CatalogDraftPresentationTarget = {
  key: string | null;
  label: string;
};

type DraftPresentationFields = {
  packagingType: CatalogPackagingType;
  units: string;
  soldOnlyComplete: boolean;
  error: string | null;
};

function presentationCountLabel(count: number): string {
  if (count === 0) {
    return "Sin presentaciones";
  }
  return `${count} ${count === 1 ? "presentación" : "presentaciones"}`;
}

function DraftPresentationDialog({
  target,
  index,
  presentations,
  disabled,
  onAdd,
  onClose,
}: {
  target: CatalogDraftPresentationTarget;
  index: number;
  presentations: readonly CatalogDraftPresentation[];
  disabled: boolean;
  onAdd: (input: Omit<CatalogDraftPresentation, "id">) => void;
  onClose: () => void;
}) {
  const form = useCatalogFormStore<DraftPresentationFields>(() => ({
    packagingType: "closed_packaging",
    units: "10",
    soldOnlyComplete: false,
    error: null,
  }));
  const packagingType = useCatalogFormValue(form, (state) => state.packagingType);
  const units = useCatalogFormValue(form, (state) => state.units);
  const soldOnlyComplete = useCatalogFormValue(form, (state) => state.soldOnlyComplete);
  const error = useCatalogFormValue(form, (state) => state.error);
  const prefix = target.key === null ? "product" : `variant-${index}`;
  const packagingId = `draft-presentation-${prefix}-packaging`;
  const unitsId = `draft-presentation-${prefix}-units`;
  const formLabel = `Agregar presentación para ${target.label}`;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseCatalogDraftPresentationInput(
      packagingType,
      units,
      soldOnlyComplete,
    );
    if (!parsed.ok) {
      form.getState().setField("error", parsed.message);
      return;
    }
    if (hasCatalogDraftPresentationConflict(presentations, target.key, parsed.data)) {
      form.getState().setField(
        "error",
        target.key === null
          ? "Ya existe una presentación con esa combinación para el producto."
          : "Ya existe una presentación con esa combinación para esta variante.",
      );
      return;
    }
    form.getState().setField("error", null);
    onAdd({ variantKey: target.key, ...parsed.data });
    onClose();
  }

  return (
    <FormModal
      open
      title={formLabel}
      description="Definí el empaque, las unidades por presentación y si se vende completo."
      submitting={disabled}
      onClose={onClose}
    >
      <form aria-label={formLabel} noValidate className="space-y-5" onSubmit={handleSubmit}>
        {error !== null ? <CatalogFormAlert message={error} /> : null}
        <div className={FIELD_GRID_CLASS}>
          <div className="space-y-2">
            <label htmlFor={packagingId} className={FIELD_LABEL_CLASS}>
              Empaque
            </label>
            <select
              id={packagingId}
              name="packagingType"
              value={packagingType}
              disabled={disabled}
              onChange={(event) => {
                form.getState().setFields({
                  packagingType: event.target.value as CatalogPackagingType,
                  error: null,
                });
              }}
              className={FIELD_INPUT_CLASS}
            >
              <option value="closed_packaging">Empaque cerrado</option>
              <option value="loose_units">Unidades sueltas</option>
            </select>
          </div>
          <div className="space-y-2">
            <label htmlFor={unitsId} className={FIELD_LABEL_CLASS}>
              Unidades por presentación
            </label>
            <input
              id={unitsId}
              name="unitsPerPresentation"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={units}
              disabled={disabled}
              onChange={(event) => {
                form.getState().setFields({ units: event.target.value, error: null });
              }}
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={soldOnlyComplete}
            disabled={disabled}
            onChange={(event) => {
              form.getState().setFields({ soldOnlyComplete: event.target.checked, error: null });
            }}
            className="size-4 accent-primary"
          />
          Se vende completo
        </label>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {CATALOG_DRAFT_PRESENTATION_STOCK_NOTE}
        </p>
        <FormModalActions submitLabel="Agregar presentación" onCancel={onClose} />
      </form>
    </FormModal>
  );
}

export function CatalogDraftPresentations({
  targets,
  presentations,
  disabled = false,
  onAdd,
  onRemove,
}: {
  targets: readonly CatalogDraftPresentationTarget[];
  presentations: readonly CatalogDraftPresentation[];
  disabled?: boolean;
  onAdd: (input: Omit<CatalogDraftPresentation, "id">) => void;
  onRemove: (id: string) => void;
}) {
  const [dialogTarget, setDialogTarget] = useState<{
    target: CatalogDraftPresentationTarget;
    index: number;
  } | null>(null);

  return (
    <div data-slot="draft-presentations" className="space-y-3">
      <ul className="space-y-3">
        {targets.map((target, index) => {
          const items = presentations.filter(
            (presentation) => presentation.variantKey === target.key,
          );
          return (
            <li
              key={target.key ?? "product"}
              data-slot="draft-presentation-target"
              className="rounded-xl border bg-card p-4 text-card-foreground"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-semibold break-words">{target.label}</h3>
                  <p className="text-xs text-muted-foreground">
                    {presentationCountLabel(items.length)}
                  </p>
                </div>
                <ModalTrigger
                  label="Agregar presentación"
                  icon={Plus}
                  disabled={disabled}
                  onClick={() => setDialogTarget({ target, index })}
                />
              </div>
              {items.length > 0 ? (
                <ul
                  aria-label={`Presentaciones de ${target.label}`}
                  className="mt-3 space-y-2 border-t pt-3"
                >
                  {items.map((presentation) => (
                    <li
                      key={presentation.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium break-words">
                          {catalogDraftPresentationLabel(presentation)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Se vende completo: {presentation.soldOnlyComplete ? "Sí" : "No"}
                        </p>
                        <p className="text-xs text-muted-foreground">Stock inicial: 0</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={disabled}
                        onClick={() => onRemove(presentation.id)}
                      >
                        Quitar presentación
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {dialogTarget !== null ? (
        <DraftPresentationDialog
          key={dialogTarget.target.key ?? "product"}
          target={dialogTarget.target}
          index={dialogTarget.index}
          presentations={presentations}
          disabled={disabled}
          onAdd={onAdd}
          onClose={() => setDialogTarget(null)}
        />
      ) : null}
    </div>
  );
}
