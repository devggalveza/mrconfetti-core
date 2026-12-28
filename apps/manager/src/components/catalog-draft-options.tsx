import { Plus, Trash2 } from "lucide-react";
import { useEffect, type KeyboardEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { DataTableCell, DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, FormSectionHeader } from "@/components/ui/field";
import { TagInput } from "@/components/ui/tag-input";
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import {
  addCatalogDraftOption,
  addCatalogDraftOptionValue,
  removeCatalogDraftOption,
  removeCatalogDraftOptionValue,
  renameCatalogDraftOption,
  type CatalogDraftGeneratedVariant,
  type CatalogDraftOption,
  type CatalogDraftOptionsError,
  type CatalogDraftOptionsModel,
} from "@/lib/catalog-draft-options";

function optionErrorCopy(error: CatalogDraftOptionsError): string {
  switch (error.code) {
    case "empty-option-name":
      return "Ingresá un nombre para la opción.";
    case "duplicate-option-name":
      return "Ya existe una opción con ese nombre.";
    case "empty-option-value":
      return "Ingresá un valor para la opción.";
    case "duplicate-option-value":
      return "Ya existe un valor con ese nombre en la opción.";
    default:
      return "Revisá las opciones del producto.";
  }
}

function optionVariantsCountLabel(count: number) {
  return `${count} ${count === 1 ? "variante" : "variantes"}`;
}

function DraftOptionNameInput({
  option,
  model,
  disabled,
  onChange,
  onError,
}: {
  option: CatalogDraftOption;
  model: CatalogDraftOptionsModel;
  disabled: boolean;
  onChange: (model: CatalogDraftOptionsModel) => void;
  onError: (message: string | null) => void;
}) {
  const form = useCatalogFormStore<{ draft: string }>(() => ({ draft: option.name }));
  const draft = useCatalogFormValue(form, (state) => state.draft);

  useEffect(() => {
    form.getState().reset({ draft: option.name });
  }, [form, option.id, option.name]);

  function commit() {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
      onError(optionErrorCopy({ code: "empty-option-name" }));
      form.getState().setField("draft", option.name);
      return;
    }
    if (trimmed === option.name) {
      form.getState().setField("draft", option.name);
      return;
    }
    const result = renameCatalogDraftOption(model, option.id, draft);
    if (!result.ok) {
      onError(optionErrorCopy(result.error));
      form.getState().setField("draft", option.name);
      return;
    }
    onError(null);
    form.getState().setField("draft", trimmed);
    onChange(result.model);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={`draft-option-${option.id}-name`} className={FIELD_LABEL_CLASS}>
        Nombre de la opción
      </label>
      <input
        id={`draft-option-${option.id}-name`}
        name={`option-${option.id}-name`}
        type="text"
        autoComplete="off"
        value={draft}
        disabled={disabled}
        onChange={(event) => form.getState().setField("draft", event.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className={FIELD_INPUT_CLASS}
      />
    </div>
  );
}

export function CatalogDraftOptionsEditor({
  model,
  disabled = false,
  onChange,
}: {
  model: CatalogDraftOptionsModel;
  disabled?: boolean;
  onChange: (model: CatalogDraftOptionsModel) => void;
}) {
  const form = useCatalogFormStore<{ error: string | null }>(() => ({ error: null }));
  const error = useCatalogFormValue(form, (state) => state.error);

  function setError(message: string | null) {
    form.getState().setField("error", message);
  }

  function handleAddOption() {
    let sequence = model.nextOptionSequence;
    let candidate = `Opción ${sequence}`;
    let result = addCatalogDraftOption(model, candidate);
    while (!result.ok && result.error.code === "duplicate-option-name" && sequence < 10000) {
      sequence += 1;
      candidate = `Opción ${sequence}`;
      result = addCatalogDraftOption(model, candidate);
    }
    if (!result.ok) {
      setError(optionErrorCopy(result.error));
      return;
    }
    setError(null);
    onChange(result.model);
  }

  function handleRemoveOption(optionId: string) {
    const result = removeCatalogDraftOption(model, optionId);
    if (!result.ok) {
      setError(optionErrorCopy(result.error));
      return;
    }
    setError(null);
    onChange(result.model);
  }

  function handleAddValue(optionId: string, value: string): boolean {
    const result = addCatalogDraftOptionValue(model, optionId, value);
    if (!result.ok) {
      setError(optionErrorCopy(result.error));
      return false;
    }
    setError(null);
    onChange(result.model);
    return true;
  }

  function handleRemoveValue(optionId: string, valueId: string) {
    const result = removeCatalogDraftOptionValue(model, optionId, valueId);
    if (!result.ok) {
      setError(optionErrorCopy(result.error));
      return;
    }
    setError(null);
    onChange(result.model);
  }

  return (
    <section aria-label="Opciones del producto" className="space-y-4">
      <FormSectionHeader
        title="Opciones del producto"
        description="Definí un nombre y uno o más valores para cada opción."
        actions={
          <Button
            type="button"
            variant="outline"
            className="min-h-10"
            disabled={disabled}
            onClick={handleAddOption}
          >
            <Plus aria-hidden="true" />
            Agregar opción
          </Button>
        }
      />
      {error !== null ? <CatalogFormAlert message={error} /> : null}
      {model.options.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Todavía no definiste opciones.
        </p>
      ) : (
        <div className="space-y-3">
          {model.options.map((option) => (
            <div
              key={option.id}
              data-slot="draft-option"
              role="group"
              aria-label={`Opción ${option.name}`}
              className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] sm:items-end"
            >
              <DraftOptionNameInput
                option={option}
                model={model}
                disabled={disabled}
                onChange={onChange}
                onError={setError}
              />
              <div className="min-w-0 space-y-2">
                <label
                  htmlFor={`draft-option-${option.id}-values`}
                  className={FIELD_LABEL_CLASS}
                >
                  Valores
                </label>
                <TagInput
                  inputId={`draft-option-${option.id}-values`}
                  inputLabel={`Valores de ${option.name}`}
                  values={option.values}
                  disabled={disabled}
                  onAdd={(value) => handleAddValue(option.id, value)}
                  onRemove={(valueId) => handleRemoveValue(option.id, valueId)}
                  removeLabel={(value) => `Quitar valor ${value} de ${option.name}`}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar opción ${option.name}`}
                title={`Quitar opción ${option.name}`}
                disabled={disabled}
                onClick={() => handleRemoveOption(option.id)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function CatalogDraftVariantsTable({
  model,
  variants,
  disabled = false,
  onExclude,
}: {
  model: CatalogDraftOptionsModel;
  variants: readonly CatalogDraftGeneratedVariant[];
  disabled?: boolean;
  onExclude: (variant: CatalogDraftGeneratedVariant) => void;
}) {
  const columns =
    model.options.length > 0
      ? [
          ...model.options.map((option) => ({ label: option.name })),
          { label: "Acción", align: "end" as const },
        ]
      : [{ label: "Variante" }, { label: "Acción", align: "end" as const }];

  return (
    <div data-slot="draft-variants" className="space-y-3">
      <FormSectionHeader
        title="Variantes generadas"
        description="Cada combinación de valores crea una variante. Quitá las que no vas a ofrecer."
        actions={
          <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            {optionVariantsCountLabel(variants.length)}
          </span>
        }
      />
      <DataTable variant="framed" label="Variantes generadas" className="min-w-xl" columns={columns}>
        {variants.length === 0 ? (
          <tr>
            <td
              colSpan={columns.length}
              className="px-3 py-6 text-left text-sm text-muted-foreground sm:text-center"
            >
              Sin variantes generadas
            </td>
          </tr>
        ) : (
          variants.map((variant) => (
            <tr key={variant.combinationKey}>
              {model.options.length > 0 ? (
                model.options.map((option) => {
                  const selection = variant.selections.find(
                    (entry) => entry.optionId === option.id,
                  );
                  return (
                    <td key={option.id} className="px-3 py-3.5 text-foreground">
                      {selection?.value ?? ""}
                    </td>
                  );
                })
              ) : (
                <td className="px-3 py-3.5 text-foreground">
                  {variant.selections.map((selection) => selection.value).join(" · ")}
                </td>
              )}
              <DataTableCell align="end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onExclude(variant)}
                >
                  Quitar
                </Button>
              </DataTableCell>
            </tr>
          ))
        )}
      </DataTable>
    </div>
  );
}
