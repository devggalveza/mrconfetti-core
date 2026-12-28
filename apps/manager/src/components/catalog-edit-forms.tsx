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
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import {
  useUpdateCatalogPresentation,
  useUpdateCatalogProduct,
  useUpdateCatalogVariant,
} from "@/hooks/use-catalog-mutations";
import {
  CATALOG_ATTRIBUTE_NOT_FOUND_COPY,
  CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE,
  CATALOG_DUPLICATE_PRESENTATION_MESSAGE,
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CATALOG_PRESENTATION_STOCK_MOVEMENTS_MESSAGE,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  catalogArchivedConflictCopy,
  catalogConflictCopy,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogProductResponse,
  type CatalogVariantAttribute,
  type CatalogVariantResponse,
} from "@/lib/catalog-api";
import { catalogMutationFailure } from "@/lib/catalog-mutations";
import { API_BASE } from "@/lib/server-api";

const PRESENTATION_STOCK_MOVEMENTS_COPY =
  "La presentación ya tiene movimientos de stock; para cambiar el empaque o las unidades creá una nueva presentación.";

type VariantValues = Record<string, string>;

type ProductNameFields = {
  name: string;
  errors: { name?: string; form?: string };
};

type VariantAttributesFields = {
  values: VariantValues;
  formError: string | null;
};

type PresentationEditFields = {
  packagingType: CatalogPackagingType;
  units: string;
  soldOnlyComplete: boolean;
  errors: { units?: string; form?: string };
};

function variantValues(variant: CatalogVariantResponse): VariantValues {
  return Object.fromEntries(
    variant.attributes.map(({ attributeId, value }) => [attributeId, value]),
  );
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
  const form = useCatalogFormStore<ProductNameFields>(() => ({
    name: product.name,
    errors: {},
  }));
  const name = useCatalogFormValue(form, (state) => state.name);
  const errors = useCatalogFormValue(form, (state) => state.errors);
  const updateProduct = useUpdateCatalogProduct();
  const [editing, setEditing] = useState(false);
  const submitting = updateProduct.isPending;
  const locked = submitting || disabled;
  const inputId = `edit-product-${product.id}-name`;

  function closeEditor() {
    setEditing(false);
    form.getState().setFields({ errors: {} });
  }

  function openEditor() {
    form.getState().reset({ name: product.name });
    setEditing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    const parsed = UpdateCatalogProductBodySchema.safeParse({ name });
    if (!parsed.success) {
      form.getState().setFields({ errors: { name: "Ingresá un nombre para el producto." } });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({
        errors: { form: "No pudimos guardar el nombre del producto. Intentá nuevamente." },
      });
      return;
    }
    form.getState().setFields({ errors: {} });
    try {
      await updateProduct.mutateAsync({ productId: product.id, body: parsed.data });
      setEditing(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ errors: { form: "No tenés permiso para editar productos." } });
        return;
      }
      if (failure.kind === "not-found") {
        onNotFound();
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({ errors: { form: "Revisá el nombre del producto." } });
        return;
      }
      if (failure.kind === "conflict") {
        form.getState().setFields({ errors: { form: catalogConflictCopy(failure.message) } });
        return;
      }
      form.getState().setFields({
        errors: { form: "No pudimos guardar el nombre del producto. Intentá nuevamente." },
      });
    }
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
                form.getState().setFields({ name: event.target.value, errors: {} });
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
  variantAttributes,
  disabled,
  onChanged,
  onNotFound,
}: {
  variant: CatalogVariantResponse;
  variantAttributes: CatalogVariantAttribute[];
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const form = useCatalogFormStore<VariantAttributesFields>(() => ({
    values: variantValues(variant),
    formError: null,
  }));
  const values = useCatalogFormValue(form, (state) => state.values);
  const formError = useCatalogFormValue(form, (state) => state.formError);
  const updateVariant = useUpdateCatalogVariant();
  const [editing, setEditing] = useState(false);
  const submitting = updateVariant.isPending;
  const locked = submitting || disabled;

  function closeEditor() {
    setEditing(false);
    form.getState().setFields({ formError: null });
  }

  function openEditor() {
    form.getState().reset({ values: variantValues(variant) });
    setEditing(true);
  }

  function updateField(attributeId: string, value: string) {
    form.getState().setFields({
      values: { ...form.getState().values, [attributeId]: value },
      formError: null,
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting || variantAttributes.length === 0) {
      return;
    }
    const parsed = UpdateCatalogVariantBodySchema.safeParse({
      attributes: variantAttributes.map((attribute) => ({
        attributeId: attribute.id,
        value: (values[attribute.id] ?? "").trim() || null,
      })),
    });
    if (!parsed.success) {
      form.getState().setFields({ formError: "Revisá los datos de la variante." });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({ formError: "No pudimos guardar la variante. Intentá nuevamente." });
      return;
    }
    form.getState().setFields({ formError: null });
    try {
      await updateVariant.mutateAsync({ variantId: variant.id, body: parsed.data });
      setEditing(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ formError: "No tenés permiso para editar variantes." });
        return;
      }
      if (failure.kind === "not-found") {
        if (failure.message === CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE) {
          form.getState().setFields({ formError: CATALOG_ATTRIBUTE_NOT_FOUND_COPY });
          return;
        }
        onNotFound();
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({ formError: "Revisá los datos de la variante." });
        return;
      }
      if (failure.kind === "conflict") {
        const archivedCopy = catalogArchivedConflictCopy(failure.message);
        form.getState().setFields({
          formError:
            archivedCopy ??
            (failure.message === CATALOG_DUPLICATE_VARIANT_MESSAGE
              ? "Ya existe una variante con esa combinación para este producto."
              : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
        });
        return;
      }
      form.getState().setFields({ formError: "No pudimos guardar la variante. Intentá nuevamente." });
    }
  }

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
        description={
          variantAttributes.length === 0
            ? "Este producto no tiene atributos de variante definidos."
            : "Dejá vacío lo que no corresponda."
        }
        submitting={submitting}
        onClose={closeEditor}
      >
        <form aria-label="Editar variante" noValidate className="space-y-5" onSubmit={handleSubmit}>
          {formError ? <CatalogFormAlert message={formError} /> : null}
          {variantAttributes.length > 0 ? (
            <div className={FIELD_GRID_CLASS}>
              {variantAttributes.map((attribute) => {
                const inputId = `edit-variant-${variant.id}-attribute-${attribute.id}`;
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
                      disabled={locked}
                      onChange={(event) => updateField(attribute.id, event.target.value)}
                      className={FIELD_INPUT_CLASS}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
          <FormModalActions
            submitLabel="Guardar variante"
            pendingLabel="Guardando…"
            submitting={submitting}
            disabled={disabled || variantAttributes.length === 0}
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
  const form = useCatalogFormStore<PresentationEditFields>(() => ({
    packagingType: presentation.packagingType,
    units: String(presentation.unitsPerPresentation),
    soldOnlyComplete: presentation.soldOnlyComplete,
    errors: {},
  }));
  const packagingType = useCatalogFormValue(form, (state) => state.packagingType);
  const units = useCatalogFormValue(form, (state) => state.units);
  const soldOnlyComplete = useCatalogFormValue(form, (state) => state.soldOnlyComplete);
  const errors = useCatalogFormValue(form, (state) => state.errors);
  const updatePresentation = useUpdateCatalogPresentation();
  const [editing, setEditing] = useState(false);
  const submitting = updatePresentation.isPending;
  const locked = submitting || disabled;
  const packagingId = `edit-presentation-${presentation.id}-packaging`;
  const unitsId = `edit-presentation-${presentation.id}-units`;
  const soldOnlyId = `edit-presentation-${presentation.id}-sold-only`;

  function closeEditor() {
    setEditing(false);
    form.getState().setFields({ errors: {} });
  }

  function openEditor() {
    form.getState().reset({
      packagingType: presentation.packagingType,
      units: String(presentation.unitsPerPresentation),
      soldOnlyComplete: presentation.soldOnlyComplete,
    });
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
      form.getState().setFields({ errors: { units: "Ingresá una cantidad de unidades mayor a 0." } });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({
        errors: { form: "No pudimos guardar la presentación. Intentá nuevamente." },
      });
      return;
    }
    form.getState().setFields({ errors: {} });
    try {
      await updatePresentation.mutateAsync({
        presentationId: presentation.id,
        body: parsed.data,
      });
      setEditing(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({
          errors: { form: "No tenés permiso para editar presentaciones." },
        });
        return;
      }
      if (failure.kind === "not-found") {
        onNotFound();
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({
          errors: { form: "Revisá los datos de la presentación." },
        });
        return;
      }
      if (failure.kind === "conflict") {
        const archivedCopy = catalogArchivedConflictCopy(failure.message);
        form.getState().setFields({
          errors: {
            form:
              archivedCopy ??
              (failure.message === CATALOG_PRESENTATION_STOCK_MOVEMENTS_MESSAGE
                ? PRESENTATION_STOCK_MOVEMENTS_COPY
                : failure.message === CATALOG_DUPLICATE_PRESENTATION_MESSAGE
                  ? "Ya existe una presentación con esa combinación para esta variante."
                  : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
          },
        });
        return;
      }
      form.getState().setFields({
        errors: { form: "No pudimos guardar la presentación. Intentá nuevamente." },
      });
    }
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
                  form.getState().setFields({
                    packagingType: event.target.value as CatalogPackagingType,
                    errors: {},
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
                disabled={locked}
                aria-invalid={errors.units ? "true" : undefined}
                aria-describedby={errors.units ? `${unitsId}-error` : undefined}
                onChange={(event) => {
                  form.getState().setFields({ units: event.target.value, errors: {} });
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
              form.getState().setFields({ soldOnlyComplete: event.target.checked, errors: {} });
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
