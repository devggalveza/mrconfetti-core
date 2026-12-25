import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { DraftVariantAttribute } from "@/components/catalog-draft-attributes";
import { CatalogFormAlert } from "@/components/catalog-states";
import { FIELD_GRID_CLASS, FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { FormModal, FormModalActions } from "@/components/ui/modal";
import {
  CreateCatalogProductVariantBodySchema,
  type CreateCatalogProductVariantBody,
} from "@/lib/catalog-api";

export type DraftVariantValues = Record<string, string>;

export function compactDraftVariantValues(
  attributes: DraftVariantAttribute[],
  values: DraftVariantValues,
): DraftVariantValues {
  const compact: DraftVariantValues = {};
  for (const attribute of attributes) {
    const trimmed = (values[attribute.id] ?? "").trim();
    if (trimmed.length > 0) {
      compact[attribute.id] = trimmed;
    }
  }
  return compact;
}

export function draftVariantBody(
  attributes: DraftVariantAttribute[],
  values: DraftVariantValues,
): CreateCatalogProductVariantBody {
  const entries = attributes.flatMap((attribute) => {
    const value = (values[attribute.id] ?? "").trim();
    return value.length > 0 ? [{ attributeName: attribute.name, value }] : [];
  });
  return entries.length > 0 ? { attributes: entries } : {};
}

export function draftVariantSummary(
  attributes: DraftVariantAttribute[],
  values: DraftVariantValues,
): string {
  const parts = attributes.flatMap((attribute) => {
    const value = (values[attribute.id] ?? "").trim();
    return value.length > 0 ? [`${attribute.name}: ${value}`] : [];
  });
  return parts.length > 0 ? parts.join(" · ") : "Variante sin atributos";
}

export function DraftVariantEditor({
  mode,
  attributes,
  initialValues,
  onSave,
  onCancel,
}: {
  mode: "add" | "edit";
  attributes: DraftVariantAttribute[];
  initialValues: DraftVariantValues;
  onSave: (values: DraftVariantValues) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<DraftVariantValues>(initialValues);
  const [error, setError] = useState<string | null>(null);
  const isAdd = mode === "add";
  const prefix = isAdd ? "draft-variant-new" : "draft-variant-edit";

  function updateField(attributeId: string, value: string) {
    setValues((current) => ({ ...current, [attributeId]: value }));
    if (error !== null) {
      setError(null);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = CreateCatalogProductVariantBodySchema.safeParse(
      draftVariantBody(attributes, values),
    );
    if (!parsed.success) {
      setError("Revisá los datos de la variante.");
      return;
    }
    onSave(compactDraftVariantValues(attributes, values));
  }

  return (
    <FormModal
      open
      title={isAdd ? "Nueva variante" : "Editar variante"}
      description={
        attributes.length === 0
          ? "Todavía no hay atributos de variante; la variante se guardará sin atributos."
          : "Completá solo los datos que diferencian esta variante."
      }
      onClose={onCancel}
    >
      <form
        aria-label={isAdd ? "Agregar variante" : "Editar variante"}
        noValidate
        className="space-y-6"
        onKeyDown={handleKeyDown}
        onSubmit={handleSubmit}
      >
        {error ? <CatalogFormAlert message={error} /> : null}
        {attributes.length > 0 ? (
          <div className={FIELD_GRID_CLASS}>
            {attributes.map((attribute) => {
              const inputId = `${prefix}-attribute-${attribute.id}`;
              return (
                <div key={attribute.id} className="space-y-2">
                  <label htmlFor={inputId} className={FIELD_LABEL_CLASS}>
                    {attribute.name}
                  </label>
                  <input
                    id={inputId}
                    name={`attribute-${attribute.id}`}
                    type="text"
                    autoComplete="off"
                    value={values[attribute.id] ?? ""}
                    onChange={(event) => updateField(attribute.id, event.target.value)}
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              );
            })}
          </div>
        ) : null}
        <FormModalActions
          submitLabel={isAdd ? "Agregar variante" : "Guardar variante"}
          onCancel={onCancel}
        />
      </form>
    </FormModal>
  );
}
