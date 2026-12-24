import { useState, type FormEvent, type KeyboardEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { AddCatalogVariantBodySchema, type AddCatalogVariantBody } from "@/lib/catalog-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

export type DraftVariantValues = {
  size: string;
  color: string;
  design: string;
  material: string;
};

export const EMPTY_DRAFT_VARIANT: DraftVariantValues = {
  size: "",
  color: "",
  design: "",
  material: "",
};

export function draftVariantValues(body: AddCatalogVariantBody): DraftVariantValues {
  return {
    size: body.size ?? "",
    color: body.color ?? "",
    design: body.design ?? "",
    material: body.material ?? "",
  };
}

export function compactDraftVariant(body: AddCatalogVariantBody): AddCatalogVariantBody {
  const compact: AddCatalogVariantBody = {};
  if (body.size !== undefined) {
    compact.size = body.size;
  }
  if (body.color !== undefined) {
    compact.color = body.color;
  }
  if (body.design !== undefined) {
    compact.design = body.design;
  }
  if (body.material !== undefined) {
    compact.material = body.material;
  }
  return compact;
}

function optionalAttribute(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseValues(values: DraftVariantValues): AddCatalogVariantBody | null {
  const parsed = AddCatalogVariantBodySchema.safeParse({
    size: optionalAttribute(values.size),
    color: optionalAttribute(values.color),
    design: optionalAttribute(values.design),
    material: optionalAttribute(values.material),
  });
  if (!parsed.success) {
    return null;
  }
  return compactDraftVariant(parsed.data);
}

export function DraftVariantEditor({
  mode,
  initialValues,
  onSave,
  onCancel,
}: {
  mode: "add" | "edit";
  initialValues: DraftVariantValues;
  onSave: (body: AddCatalogVariantBody) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<DraftVariantValues>(initialValues);
  const [error, setError] = useState<string | null>(null);
  const isAdd = mode === "add";
  const prefix = isAdd ? "draft-variant-new" : "draft-variant-edit";

  function updateField(field: keyof DraftVariantValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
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
    const body = parseValues(values);
    if (body === null) {
      setError("Revisá los datos de la variante.");
      return;
    }
    onSave(body);
  }

  return (
    <form
      aria-label={isAdd ? "Agregar variante" : "Editar variante"}
      noValidate
      className="space-y-4 rounded-xl border bg-background p-4"
      onKeyDown={handleKeyDown}
      onSubmit={handleSubmit}
    >
      <h3 className="font-semibold">{isAdd ? "Nueva variante" : "Editar variante"}</h3>
      {error ? <CatalogFormAlert message={error} /> : null}
      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor={`${prefix}-size`} className={LABEL_CLASS}>
            Talla
          </label>
          <input
            id={`${prefix}-size`}
            name="size"
            type="text"
            autoComplete="off"
            value={values.size}
            onChange={(event) => updateField("size", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${prefix}-color`} className={LABEL_CLASS}>
            Color
          </label>
          <input
            id={`${prefix}-color`}
            name="color"
            type="text"
            autoComplete="off"
            value={values.color}
            onChange={(event) => updateField("color", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${prefix}-design`} className={LABEL_CLASS}>
            Diseño
          </label>
          <input
            id={`${prefix}-design`}
            name="design"
            type="text"
            autoComplete="off"
            value={values.design}
            onChange={(event) => updateField("design", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${prefix}-material`} className={LABEL_CLASS}>
            Material
          </label>
          <input
            id={`${prefix}-material`}
            name="material"
            type="text"
            autoComplete="off"
            value={values.material}
            onChange={(event) => updateField("material", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="min-h-10">
          {isAdd ? "Agregar variante" : "Guardar variante"}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
