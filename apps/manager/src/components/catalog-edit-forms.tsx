import { useNavigate } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import {
  FIELD_GRID_CLASS,
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  SwitchField,
} from "@/components/ui/field";
import { FormModal, FormModalActions, ModalTrigger } from "@/components/ui/modal";
import {
  CATALOG_DUPLICATE_PRESENTATION_MESSAGE,
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CATALOG_PRESENTATION_STOCK_MOVEMENTS_MESSAGE,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  catalogArchivedConflictCopy,
  catalogConflictCopy,
  updateCatalogPresentation,
  updateCatalogProduct,
  updateCatalogVariant,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogProductResponse,
  type CatalogVariantResponse,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

const PRESENTATION_STOCK_MOVEMENTS_COPY =
  "La presentación ya tiene movimientos de stock; para cambiar el empaque o las unidades creá una nueva presentación.";

type VariantValues = {
  size: string;
  color: string;
  design: string;
  material: string;
};

function variantValues(variant: CatalogVariantResponse): VariantValues {
  return {
    size: variant.size ?? "",
    color: variant.color ?? "",
    design: variant.design ?? "",
    material: variant.material ?? "",
  };
}

function nullableAttribute(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function ProductNameForm({
  product,
  disabled,
  onChanged,
  onNotFound,
}: {
  product: CatalogProductResponse;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(product.name);
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const inputId = `edit-product-${product.id}-name`;

  function closeEditor() {
    setEditing(false);
    setErrors({});
  }

  function openEditor() {
    setName(product.name);
    setErrors({});
    setEditing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    const parsed = UpdateCatalogProductBodySchema.safeParse({ name });
    if (!parsed.success) {
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar el nombre del producto. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCatalogProduct(API_BASE, product.id, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setEditing(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para editar productos." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá el nombre del producto." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: catalogConflictCopy(result.failure.message) });
      return;
    }
    setErrors({ form: "No pudimos guardar el nombre del producto. Intentá nuevamente." });
  }

  return (
    <>
      <ModalTrigger
        label="Editar producto"
        icon={Pencil}
        disabled={disabled}
        onClick={openEditor}
      />
      <FormModal
        open={editing}
        title="Editar producto"
        description="Cambiá el nombre con el que se identifica en el catálogo."
        submitting={submitting}
        onClose={closeEditor}
      >
        <form aria-label="Editar producto" noValidate className="space-y-5" onSubmit={handleSubmit}>
          {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
          <div className="space-y-2">
            <label htmlFor={inputId} className={FIELD_LABEL_CLASS}>
              Nombre del producto
            </label>
            <input
              id={inputId}
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={locked}
              aria-invalid={errors.name ? "true" : undefined}
              aria-describedby={errors.name ? `${inputId}-error` : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setErrors({});
              }}
              className={FIELD_INPUT_CLASS}
            />
            {errors.name ? (
              <p id={`${inputId}-error`} role="alert" className="text-sm text-destructive">
                {errors.name}
              </p>
            ) : null}
          </div>
          <FormModalActions
            submitLabel="Guardar nombre"
            pendingLabel="Guardando…"
            submitting={submitting}
            disabled={disabled}
            onCancel={closeEditor}
          />
        </form>
      </FormModal>
    </>
  );
}

export function VariantAttributesForm({
  variant,
  disabled,
  onChanged,
  onNotFound,
}: {
  variant: CatalogVariantResponse;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<VariantValues>(() => variantValues(variant));
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;

  function closeEditor() {
    setEditing(false);
    setFormError(null);
  }

  function openEditor() {
    setValues(variantValues(variant));
    setFormError(null);
    setEditing(true);
  }

  function updateField(field: keyof VariantValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    const parsed = UpdateCatalogVariantBodySchema.safeParse({
      size: nullableAttribute(values.size),
      color: nullableAttribute(values.color),
      design: nullableAttribute(values.design),
      material: nullableAttribute(values.material),
    });
    if (!parsed.success) {
      setFormError("Revisá los datos de la variante.");
      return;
    }
    if (!API_BASE) {
      setFormError("No pudimos guardar la variante. Intentá nuevamente.");
      return;
    }
    setFormError(null);
    setSubmitting(true);
    const result = await updateCatalogVariant(API_BASE, variant.id, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setEditing(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setFormError("No tenés permiso para editar variantes.");
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setFormError("Revisá los datos de la variante.");
      return;
    }
    if (result.failure.kind === "conflict") {
      const archivedCopy = catalogArchivedConflictCopy(result.failure.message);
      setFormError(
        archivedCopy ??
          (result.failure.message === CATALOG_DUPLICATE_VARIANT_MESSAGE
            ? "Ya existe una variante con esa combinación para este producto."
            : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
      );
      return;
    }
    setFormError("No pudimos guardar la variante. Intentá nuevamente.");
  }

  const fields: { key: keyof VariantValues; label: string }[] = [
    { key: "size", label: "Talla" },
    { key: "color", label: "Color" },
    { key: "design", label: "Diseño" },
    { key: "material", label: "Material" },
  ];

  return (
    <>
      <ModalTrigger
        label="Editar variante"
        icon={Pencil}
        iconOnly
        disabled={disabled}
        onClick={openEditor}
      />
      <FormModal
        open={editing}
        title="Editar variante"
        description="Dejá vacío lo que no corresponda."
        submitting={submitting}
        onClose={closeEditor}
      >
        <form aria-label="Editar variante" noValidate className="space-y-5" onSubmit={handleSubmit}>
          {formError ? <CatalogFormAlert message={formError} /> : null}
          <div className={FIELD_GRID_CLASS}>
            {fields.map(({ key, label }) => {
              const inputId = `edit-variant-${variant.id}-${key}`;
              return (
                <div key={key} className="space-y-2">
                  <label htmlFor={inputId} className={FIELD_LABEL_CLASS}>
                    {label}
                  </label>
                  <input
                    id={inputId}
                    name={key}
                    type="text"
                    autoComplete="off"
                    value={values[key]}
                    disabled={locked}
                    onChange={(event) => updateField(key, event.target.value)}
                    className={FIELD_INPUT_CLASS}
                  />
                </div>
              );
            })}
          </div>
          <FormModalActions
            submitLabel="Guardar variante"
            pendingLabel="Guardando…"
            submitting={submitting}
            disabled={disabled}
            onCancel={closeEditor}
          />
        </form>
      </FormModal>
    </>
  );
}

export function PresentationEditForm({
  presentation,
  disabled,
  onChanged,
  onNotFound,
}: {
  presentation: CatalogPresentationResponse;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [packagingType, setPackagingType] = useState<CatalogPackagingType>(
    presentation.packagingType,
  );
  const [units, setUnits] = useState(String(presentation.unitsPerPresentation));
  const [soldOnlyComplete, setSoldOnlyComplete] = useState(presentation.soldOnlyComplete);
  const [errors, setErrors] = useState<{ units?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const packagingId = `edit-presentation-${presentation.id}-packaging`;
  const unitsId = `edit-presentation-${presentation.id}-units`;
  const soldOnlyId = `edit-presentation-${presentation.id}-sold-only`;

  function closeEditor() {
    setEditing(false);
    setErrors({});
  }

  function openEditor() {
    setPackagingType(presentation.packagingType);
    setUnits(String(presentation.unitsPerPresentation));
    setSoldOnlyComplete(presentation.soldOnlyComplete);
    setErrors({});
    setEditing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    const trimmed = units.trim();
    const unitsValue = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
    const parsed = UpdateCatalogPresentationBodySchema.safeParse({
      packagingType,
      unitsPerPresentation: unitsValue,
      soldOnlyComplete,
    });
    if (!parsed.success) {
      setErrors({ units: "Ingresá una cantidad de unidades mayor a 0." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar la presentación. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCatalogPresentation(API_BASE, presentation.id, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setEditing(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para editar presentaciones." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos de la presentación." });
      return;
    }
    if (result.failure.kind === "conflict") {
      const archivedCopy = catalogArchivedConflictCopy(result.failure.message);
      setErrors({
        form:
          archivedCopy ??
          (result.failure.message === CATALOG_PRESENTATION_STOCK_MOVEMENTS_MESSAGE
            ? PRESENTATION_STOCK_MOVEMENTS_COPY
            : result.failure.message === CATALOG_DUPLICATE_PRESENTATION_MESSAGE
              ? "Ya existe una presentación con esa combinación para esta variante."
              : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
      });
      return;
    }
    setErrors({ form: "No pudimos guardar la presentación. Intentá nuevamente." });
  }

  return (
    <>
      <ModalTrigger
        label="Editar presentación"
        icon={Pencil}
        iconOnly
        disabled={disabled}
        onClick={openEditor}
      />
      <FormModal
        open={editing}
        title="Editar presentación"
        description="Con movimientos de stock, el empaque y las unidades ya no se pueden cambiar."
        submitting={submitting}
        onClose={closeEditor}
      >
        <form
          aria-label="Editar presentación"
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
          <div className={FIELD_GRID_CLASS}>
            <div className="space-y-2">
              <label htmlFor={packagingId} className={FIELD_LABEL_CLASS}>
                Tipo de presentación
              </label>
              <select
                id={packagingId}
                name="packagingType"
                value={packagingType}
                disabled={locked}
                onChange={(event) => {
                  setPackagingType(event.target.value as CatalogPackagingType);
                  setErrors({});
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
                disabled={locked}
                aria-invalid={errors.units ? "true" : undefined}
                aria-describedby={errors.units ? `${unitsId}-error` : undefined}
                onChange={(event) => {
                  setUnits(event.target.value);
                  setErrors({});
                }}
                className={FIELD_INPUT_CLASS}
              />
              {errors.units ? (
                <p id={`${unitsId}-error`} role="alert" className="text-sm text-destructive">
                  {errors.units}
                </p>
              ) : null}
            </div>
          </div>
          <SwitchField
            id={soldOnlyId}
            name="soldOnlyComplete"
            label="Se vende completo"
            description="Solo se ofrece la presentación entera."
            checked={soldOnlyComplete}
            disabled={locked}
            onChange={(event) => {
              setSoldOnlyComplete(event.target.checked);
              setErrors({});
            }}
          />
          <FormModalActions
            submitLabel="Guardar presentación"
            pendingLabel="Guardando…"
            submitting={submitting}
            disabled={disabled}
            onCancel={closeEditor}
          />
        </form>
      </FormModal>
    </>
  );
}
