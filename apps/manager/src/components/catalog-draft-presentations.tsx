import { ChevronDown, ChevronRight, Info } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_GRID_CLASS, FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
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

type ExpandedState = "auto" | "closed" | string | null;

function DraftPresentationPanel({
  target,
  index,
  presentations,
  disabled,
  onAdd,
  onRemove,
}: {
  target: CatalogDraftPresentationTarget;
  index: number;
  presentations: readonly CatalogDraftPresentation[];
  disabled: boolean;
  onAdd: (input: Omit<CatalogDraftPresentation, "id">) => void;
  onRemove: (id: string) => void;
}) {
  const [packagingType, setPackagingType] = useState<CatalogPackagingType>("closed_packaging");
  const [units, setUnits] = useState("10");
  const [soldOnlyComplete, setSoldOnlyComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prefix = target.key === null ? "product" : `variant-${index}`;
  const packagingId = `draft-presentation-${prefix}-packaging`;
  const unitsId = `draft-presentation-${prefix}-units`;
  const items = presentations.filter((presentation) => presentation.variantKey === target.key);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseCatalogDraftPresentationInput(
      packagingType,
      units,
      soldOnlyComplete,
    );
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    if (hasCatalogDraftPresentationConflict(presentations, target.key, parsed.data)) {
      setError(
        target.key === null
          ? "Ya existe una presentación con esa combinación para el producto."
          : "Ya existe una presentación con esa combinación para esta variante.",
      );
      return;
    }
    setError(null);
    onAdd({ variantKey: target.key, ...parsed.data });
  }

  return (
    <div data-slot="draft-presentation-panel" className="space-y-4 border-t px-4 py-4">
      <form
        aria-label={`Agregar presentación para ${target.label}`}
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit}
      >
        <h3 className="text-sm font-semibold">Agregar presentación</h3>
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
              onChange={(event) => setPackagingType(event.target.value as CatalogPackagingType)}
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
              onChange={(event) => setUnits(event.target.value)}
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={soldOnlyComplete}
            disabled={disabled}
            onChange={(event) => setSoldOnlyComplete(event.target.checked)}
            className="size-4 accent-primary"
          />
          Se vende completo
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Info className="size-4 shrink-0" aria-hidden="true" />
            {CATALOG_DRAFT_PRESENTATION_STOCK_NOTE}
          </p>
          <Button type="submit" className="min-h-10" disabled={disabled}>
            Agregar presentación
          </Button>
        </div>
      </form>
      {items.length > 0 ? (
        <ul aria-label={`Presentaciones de ${target.label}`} className="space-y-2">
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
    </div>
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
  const [expanded, setExpanded] = useState<ExpandedState>("auto");
  const firstTarget = targets[0];
  const activeKey =
    expanded === "auto" ? (firstTarget === undefined ? "closed" : firstTarget.key) : expanded;

  function toggle(key: string | null) {
    if (activeKey === key) {
      setExpanded("closed");
      return;
    }
    setExpanded(key);
  }

  return (
    <div data-slot="draft-presentations" className="space-y-3">
      <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
        <div className="divide-y">
          {targets.map((target, index) => {
            const items = presentations.filter(
              (presentation) => presentation.variantKey === target.key,
            );
            const isExpanded = activeKey === target.key;
            const panelId = `draft-presentation-panel-${target.key === null ? "product" : index}`;
            return (
              <div key={target.key ?? "product"} data-slot="draft-presentation-target">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  disabled={disabled}
                  onClick={() => toggle(target.key)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {isExpanded ? (
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="truncate text-sm font-semibold">{target.label}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {items.length === 0
                      ? "Sin presentaciones"
                      : `${items.length} ${items.length === 1 ? "presentación" : "presentaciones"}`}
                  </span>
                </button>
                {isExpanded ? (
                  <div id={panelId}>
                    <DraftPresentationPanel
                      key={target.key ?? "product"}
                      target={target}
                      index={index}
                      presentations={presentations}
                      disabled={disabled}
                      onAdd={onAdd}
                      onRemove={onRemove}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
