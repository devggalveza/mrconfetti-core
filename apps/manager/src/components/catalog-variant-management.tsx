import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Tag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { PresentationEditForm, VariantAttributesForm } from "@/components/catalog-edit-forms";
import { CatalogFormAlert, CatalogUncertainResult } from "@/components/catalog-states";
import { StatusBadge } from "@/components/status-badge";
import {
  FIELD_GRID_CLASS,
  FIELD_INPUT_CLASS,
  FIELD_LABEL_CLASS,
  SwitchField,
} from "@/components/ui/field";
import { buttonVariants } from "@/components/ui/button";
import { FormModal, FormModalActions, ModalTrigger } from "@/components/ui/modal";
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import {
  useAddCatalogPresentation,
  useAddCatalogVariant,
  useUpdateCatalogPresentationPrices,
} from "@/hooks/use-catalog-mutations";
import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  CATALOG_ATTRIBUTE_NOT_FOUND_COPY,
  CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE,
  CATALOG_DUPLICATE_PRESENTATION_MESSAGE,
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  UpdateCatalogPresentationPricesBodySchema,
  catalogArchivedConflictCopy,
  centavosToInputValue,
  formatQuetzales,
  parseQuetzalesInput,
  presentationCost,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogVariantAttribute,
  type CatalogVariantResponse,
  type UpdateCatalogPresentationPricesBody,
} from "@/lib/catalog-api";
import { catalogMutationFailure } from "@/lib/catalog-mutations";
import { API_BASE } from "@/lib/server-api";
import { cn } from "@/lib/utils";

type VariantValues = Record<string, string>;

type VariantFormFields = {
  values: VariantValues;
  error: string | null;
};

type PresentationFormFields = {
  packagingType: CatalogPackagingType;
  units: string;
  soldOnlyComplete: boolean;
  unitsError: string | null;
  error: string | null;
};

type PresentationPriceFields = {
  sellingInput: string;
  costInput: string;
  errors: { selling?: string; cost?: string; form?: string };
};

export function AddCatalogVariantForm({
  productId,
  variantAttributes,
  onChanged,
  onNotFound,
}: {
  productId: string;
  variantAttributes: CatalogVariantAttribute[];
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const form = useCatalogFormStore<VariantFormFields>(() => ({ values: {}, error: null }));
  const values = useCatalogFormValue(form, (state) => state.values);
  const error = useCatalogFormValue(form, (state) => state.error);
  const addVariant = useAddCatalogVariant();
  const [open, setOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const submitting = addVariant.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setUncertain(false);
    const entries = variantAttributes.flatMap((attribute) => {
      const trimmed = (values[attribute.id] ?? "").trim();
      return trimmed.length > 0 ? [{ attributeId: attribute.id, value: trimmed }] : [];
    });
    const parsed = AddCatalogVariantBodySchema.safeParse(
      entries.length > 0 ? { attributes: entries } : {},
    );
    if (!parsed.success) {
      form.getState().setFields({ error: "Revisá los datos de la variante." });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({ error: "No pudimos guardar la variante. Intentá nuevamente." });
      return;
    }
    form.getState().setFields({ error: null });
    try {
      await addVariant.mutateAsync({ productId, body: parsed.data });
      setOpen(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "conflict") {
        const archivedCopy = catalogArchivedConflictCopy(failure.message);
        form.getState().setFields({
          error:
            archivedCopy ??
            (failure.message === CATALOG_DUPLICATE_VARIANT_MESSAGE
              ? "Ya existe una variante con esa combinación para este producto."
              : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
        });
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({ error: "Revisá los datos de la variante." });
        return;
      }
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ error: "No tenés permiso para modificar el catálogo." });
        return;
      }
      if (failure.kind === "not-found") {
        if (failure.message === CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE) {
          form.getState().setFields({ error: CATALOG_ATTRIBUTE_NOT_FOUND_COPY });
          return;
        }
        onNotFound();
        return;
      }
      setUncertain(true);
    }
  }

  function openForm() {
    form.getState().reset();
    setUncertain(false);
    setOpen(true);
  }

  function closeForm() {
    setOpen(false);
    if (uncertain) {
      onChanged();
    }
  }

  function updateValue(attributeId: string, value: string) {
    form.getState().setFields({
      values: { ...form.getState().values, [attributeId]: value },
    });
  }

  return (
    <>
      <ModalTrigger
        label="Agregar variante"
        icon={Plus}
        variant="default"
        size="default"
        onClick={openForm}
      />
      <FormModal
        open={open}
        title="Agregar variante"
        description={
          variantAttributes.length === 0
            ? "Este producto no tiene atributos de variante definidos; la variante se agregará sin atributos."
            : "Completá solo los datos que diferencian esta variante."
        }
        submitting={submitting}
        onClose={closeForm}
      >
        <form
          aria-label="Agregar variante"
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          {uncertain ? <CatalogUncertainResult /> : null}
          {error ? <CatalogFormAlert message={error} /> : null}
          {variantAttributes.length > 0 ? (
            <div className={FIELD_GRID_CLASS}>
              {variantAttributes.map((attribute) => {
                const inputId = `variant-attribute-${attribute.id}`;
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
                      disabled={submitting}
                      onChange={(event) => updateValue(attribute.id, event.target.value)}
                      className={FIELD_INPUT_CLASS}
                    />
                  </div>
                );
              })}
            </div>
          ) : null}
          <FormModalActions
            submitLabel="Agregar variante"
            pendingLabel="Agregando…"
            submitting={submitting}
            onCancel={closeForm}
          />
        </form>
      </FormModal>
    </>
  );
}

function AddCatalogPresentationForm({
  variantId,
  variantLabel,
  disabled,
  onChanged,
}: {
  variantId: string;
  variantLabel: string;
  disabled: boolean;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const form = useCatalogFormStore<PresentationFormFields>(() => ({
    packagingType: "closed_packaging",
    units: "1",
    soldOnlyComplete: false,
    unitsError: null,
    error: null,
  }));
  const packagingType = useCatalogFormValue(form, (state) => state.packagingType);
  const units = useCatalogFormValue(form, (state) => state.units);
  const soldOnlyComplete = useCatalogFormValue(form, (state) => state.soldOnlyComplete);
  const unitsError = useCatalogFormValue(form, (state) => state.unitsError);
  const error = useCatalogFormValue(form, (state) => state.error);
  const addPresentation = useAddCatalogPresentation();
  const [open, setOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const submitting = addPresentation.isPending;

  const packagingId = `presentation-packaging-${variantId}`;
  const unitsId = `presentation-units-${variantId}`;
  const soldOnlyId = `presentation-sold-only-${variantId}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setUncertain(false);
    const trimmed = units.trim();
    const unitsValue = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
    const parsed = AddCatalogPresentationBodySchema.safeParse({
      packagingType,
      unitsPerPresentation: unitsValue,
      soldOnlyComplete,
    });
    if (!parsed.success) {
      form.getState().setFields({ unitsError: "Ingresá una cantidad de unidades mayor a 0." });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({
        error: "No pudimos guardar la presentación. Intentá nuevamente.",
      });
      return;
    }
    form.getState().setFields({ unitsError: null, error: null });
    try {
      await addPresentation.mutateAsync({ variantId, body: parsed.data });
      setOpen(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "conflict") {
        const archivedCopy = catalogArchivedConflictCopy(failure.message);
        form.getState().setFields({
          error:
            archivedCopy ??
            (failure.message === CATALOG_DUPLICATE_PRESENTATION_MESSAGE
              ? "Ya existe una presentación con esa combinación para esta variante."
              : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
        });
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({ error: "Revisá los datos de la presentación." });
        return;
      }
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ error: "No tenés permiso para modificar el catálogo." });
        return;
      }
      setUncertain(true);
    }
  }

  function openForm() {
    form.getState().reset();
    setUncertain(false);
    setOpen(true);
  }

  function closeForm() {
    setOpen(false);
    if (uncertain) {
      onChanged();
    }
  }

  return (
    <>
      <ModalTrigger
        label="Agregar presentación"
        icon={Plus}
        disabled={disabled}
        onClick={openForm}
      />
      <FormModal
        open={open}
        title="Agregar presentación"
        description={variantLabel}
        submitting={submitting}
        onClose={closeForm}
      >
        <form
          aria-label={`Agregar presentación para variante ${variantId}`}
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          {uncertain ? <CatalogUncertainResult /> : null}
          {error ? <CatalogFormAlert message={error} /> : null}
          <div className={FIELD_GRID_CLASS}>
            <div className="space-y-2">
              <label htmlFor={packagingId} className={FIELD_LABEL_CLASS}>
                Tipo de presentación
              </label>
              <select
                id={packagingId}
                name="packagingType"
                value={packagingType}
                disabled={submitting}
                onChange={(event) =>
                  form
                    .getState()
                    .setField("packagingType", event.target.value as CatalogPackagingType)
                }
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
                disabled={submitting}
                aria-invalid={unitsError ? "true" : undefined}
                aria-describedby={unitsError ? `${unitsId}-error` : undefined}
                onChange={(event) => form.getState().setField("units", event.target.value)}
                className={FIELD_INPUT_CLASS}
              />
              {unitsError ? (
                <p id={`${unitsId}-error`} className="text-sm text-destructive">
                  {unitsError}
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
            disabled={submitting}
            onChange={(event) =>
              form.getState().setField("soldOnlyComplete", event.target.checked)
            }
          />
          <FormModalActions
            submitLabel="Agregar presentación"
            pendingLabel="Agregando…"
            submitting={submitting}
            onCancel={closeForm}
          />
        </form>
      </FormModal>
    </>
  );
}

function presentationLabel(presentation: CatalogPresentationResponse) {
  const packaging =
    presentation.packagingType === "closed_packaging" ? "Empaque cerrado" : "Unidades sueltas";
  return `${packaging} · ${presentation.unitsPerPresentation} unidades`;
}

function PresentationAmount({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-sm">
      <span className="block text-xs text-muted-foreground">
        {label}
        <span className="sr-only">: </span>
      </span>
      <span className="font-medium text-foreground tabular-nums">{value}</span>
    </p>
  );
}

function PresentationPriceEditor({
  presentation,
  canReadCosts,
  disabled,
  onChanged,
}: {
  presentation: CatalogPresentationResponse;
  canReadCosts: boolean;
  disabled: boolean;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const form = useCatalogFormStore<PresentationPriceFields>(() => ({
    sellingInput: centavosToInputValue(presentation.sellingPriceCentavos),
    costInput: "",
    errors: {},
  }));
  const sellingInput = useCatalogFormValue(form, (state) => state.sellingInput);
  const costInput = useCatalogFormValue(form, (state) => state.costInput);
  const errors = useCatalogFormValue(form, (state) => state.errors);
  const updatePrices = useUpdateCatalogPresentationPrices();
  const [editing, setEditing] = useState(false);
  const submitting = updatePrices.isPending;
  const locked = submitting || disabled;

  const currentCost = presentationCost(presentation, canReadCosts);

  function openEditor() {
    form.getState().reset({
      sellingInput: centavosToInputValue(presentation.sellingPriceCentavos),
      costInput:
        canReadCosts && typeof currentCost === "number" ? centavosToInputValue(currentCost) : "",
    });
    setEditing(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    const nextErrors: { selling?: string; cost?: string; form?: string } = {};
    const body: UpdateCatalogPresentationPricesBody = {};
    if (sellingInput.trim().length > 0) {
      const parsed = parseQuetzalesInput(sellingInput);
      if (parsed === null) {
        nextErrors.selling = "Ingresá un monto con hasta dos decimales.";
      } else {
        body.sellingPriceCentavos = parsed;
      }
    }
    if (canReadCosts && costInput.trim().length > 0) {
      const parsed = parseQuetzalesInput(costInput);
      if (parsed === null) {
        nextErrors.cost = "Ingresá un monto con hasta dos decimales.";
      } else {
        body.costCentavos = parsed;
      }
    }
    if (nextErrors.selling || nextErrors.cost) {
      form.getState().setFields({ errors: nextErrors });
      return;
    }
    const validated = UpdateCatalogPresentationPricesBodySchema.safeParse(body);
    if (!validated.success) {
      form.getState().setFields({ errors: { form: "Ingresá al menos un precio para actualizar." } });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({
        errors: { form: "No pudimos guardar los precios. Intentá nuevamente." },
      });
      return;
    }
    form.getState().setFields({ errors: {} });
    try {
      await updatePrices.mutateAsync({
        presentationId: presentation.id,
        body: validated.data,
      });
      setEditing(false);
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "invalid") {
        form.getState().setFields({ errors: { form: "Revisá los precios ingresados." } });
        return;
      }
      if (failure.kind === "conflict") {
        form.getState().setFields({
          errors: {
            form:
              catalogArchivedConflictCopy(failure.message) ?? CATALOG_NEUTRAL_CONFLICT_MESSAGE,
          },
        });
        return;
      }
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ errors: { form: "No tenés permiso para modificar precios." } });
        return;
      }
      form.getState().setFields({
        errors: { form: "No pudimos guardar los precios. Intentá nuevamente." },
      });
    }
  }

  function closeEditor() {
    setEditing(false);
    form.getState().setFields({ errors: {} });
  }

  return (
    <>
      <ModalTrigger label="Editar precios" icon={Tag} disabled={disabled} onClick={openEditor} />
      <FormModal
        open={editing}
        title="Editar precios"
        description={presentationLabel(presentation)}
        submitting={submitting}
        onClose={closeEditor}
      >
        <form noValidate aria-label="Editar precios" className="space-y-5" onSubmit={handleSubmit}>
          {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
          <div className={FIELD_GRID_CLASS}>
            <div className="space-y-2">
              <label htmlFor={`selling-${presentation.id}`} className={FIELD_LABEL_CLASS}>
                Precio de venta (Q)
              </label>
              <input
                id={`selling-${presentation.id}`}
                name="sellingPrice"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={sellingInput}
                disabled={locked}
                aria-invalid={errors.selling ? "true" : undefined}
                aria-describedby={errors.selling ? `selling-${presentation.id}-error` : undefined}
                onChange={(event) =>
                  form.getState().setField("sellingInput", event.target.value)
                }
                className={FIELD_INPUT_CLASS}
              />
              {errors.selling ? (
                <p id={`selling-${presentation.id}-error`} className="text-sm text-destructive">
                  {errors.selling}
                </p>
              ) : null}
            </div>
            {canReadCosts ? (
              <div className="space-y-2">
                <label htmlFor={`cost-${presentation.id}`} className={FIELD_LABEL_CLASS}>
                  Costo (Q)
                </label>
                <input
                  id={`cost-${presentation.id}`}
                  name="cost"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={costInput}
                  disabled={locked}
                  aria-invalid={errors.cost ? "true" : undefined}
                  aria-describedby={errors.cost ? `cost-${presentation.id}-error` : undefined}
                  onChange={(event) => form.getState().setField("costInput", event.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
                {errors.cost ? (
                  <p id={`cost-${presentation.id}-error`} className="text-sm text-destructive">
                    {errors.cost}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <FormModalActions
            submitLabel="Guardar precios"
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

function CatalogPresentationItem({
  presentation,
  variantArchived,
  canManage,
  canReadCosts,
  canManageStock,
  canReadStock,
  disabled,
  onChanged,
  onNotFound,
}: {
  presentation: CatalogPresentationResponse;
  variantArchived: boolean;
  canManage: boolean;
  canReadCosts: boolean;
  canManageStock: boolean;
  canReadStock: boolean;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const cost = presentationCost(presentation, canReadCosts);
  const archived = variantArchived || presentation.archivedAt !== null;
  const editable = canManage && !archived;
  const stockAction =
    canManageStock && !archived
      ? {
          label: "Agregar stock",
          ariaLabel: `Agregar stock a ${presentationLabel(presentation)}`,
          hash: "movimiento",
        }
      : canReadStock
        ? {
            label: "Ver stock",
            ariaLabel: `Ver stock de ${presentationLabel(presentation)}`,
            hash: undefined,
          }
        : null;

  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{presentationLabel(presentation)}</p>
          {archived ? <StatusBadge tone="neutral">Presentación archivada</StatusBadge> : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Se vende completo: {presentation.soldOnlyComplete ? "Sí" : "No"}
        </p>
      </div>
      <div className="flex gap-6">
        <div className="w-32">
          {presentation.sellingPriceCentavos === null ? (
            <p className="text-sm text-muted-foreground">Sin precio de venta</p>
          ) : (
            <PresentationAmount
              label="Precio de venta"
              value={formatQuetzales(presentation.sellingPriceCentavos)}
            />
          )}
        </div>
        {cost !== undefined ? (
          <div className="w-24">
            {cost === null ? (
              <p className="text-sm text-muted-foreground">Sin costo</p>
            ) : (
              <PresentationAmount label="Costo" value={formatQuetzales(cost)} />
            )}
          </div>
        ) : null}
      </div>
      {stockAction !== null || (canManage && !variantArchived) ? (
        <div className="flex max-w-full flex-wrap items-center justify-end gap-1 sm:min-w-56 sm:flex-nowrap">
          {stockAction !== null ? (
            <Link
              to="/inventario/$presentationId"
              params={{ presentationId: presentation.id }}
              hash={stockAction.hash}
              aria-label={stockAction.ariaLabel}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {stockAction.label}
            </Link>
          ) : null}
          {canManage && !variantArchived ? (
            <>
              {editable ? (
                <>
                  <PresentationPriceEditor
                    presentation={presentation}
                    canReadCosts={canReadCosts}
                    disabled={disabled}
                    onChanged={onChanged}
                  />
                  <PresentationEditForm
                    presentation={presentation}
                    disabled={disabled}
                    onChanged={onChanged}
                    onNotFound={onNotFound}
                  />
                </>
              ) : null}
              <CatalogArchiveAction
                target="presentation"
                id={presentation.id}
                archived={presentation.archivedAt !== null}
                disabled={disabled}
                iconOnly
                onChanged={onChanged}
                onNotFound={onNotFound}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function CatalogVariantCard({
  variant,
  variantAttributes,
  productArchived,
  canManage,
  canReadCosts,
  canManageStock,
  canReadStock,
  disabled,
  mode = "full",
  onChanged,
  onNotFound,
}: {
  variant: CatalogVariantResponse;
  variantAttributes: CatalogVariantAttribute[];
  productArchived: boolean;
  canManage: boolean;
  canReadCosts: boolean;
  canManageStock: boolean;
  canReadStock: boolean;
  disabled: boolean;
  mode?: "full" | "variants" | "presentations";
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const variantArchived = productArchived || variant.archivedAt !== null;
  const variantLabel =
    variant.attributes.length > 0
      ? variant.attributes.map(({ name, value }) => `${name}: ${value}`).join(" · ")
      : "Variante sin atributos";
  const titleId = `variant-${variant.id}-title`;
  const showPresentations = mode !== "variants";
  const showVariantActions = mode !== "presentations";
  const showPresentationActions = mode !== "variants";

  return (
    <article
      aria-labelledby={titleId}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground"
    >
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
          showPresentations ? "border-b" : null,
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 id={titleId} className="min-w-0 text-sm font-semibold break-words">
            {variantLabel}
          </h3>
          {variantArchived ? <StatusBadge tone="neutral">Variante archivada</StatusBadge> : null}
        </div>
        {canManage && !productArchived ? (
          <div className="flex items-center gap-1">
            {showPresentationActions && !variantArchived ? (
              <AddCatalogPresentationForm
                variantId={variant.id}
                variantLabel={variantLabel}
                disabled={disabled}
                onChanged={onChanged}
              />
            ) : null}
            {showVariantActions && !variantArchived ? (
              <VariantAttributesForm
                variant={variant}
                variantAttributes={variantAttributes}
                disabled={disabled}
                onChanged={onChanged}
                onNotFound={onNotFound}
              />
            ) : null}
            {showVariantActions ? (
              <CatalogArchiveAction
                target="variant"
                id={variant.id}
                archived={variant.archivedAt !== null}
                disabled={disabled}
                iconOnly
                onChanged={onChanged}
                onNotFound={onNotFound}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      {showPresentations && variant.presentations.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          Esta variante todavía no tiene presentaciones.
        </p>
      ) : null}
      {showPresentations && variant.presentations.length > 0 ? (
        <ul className="divide-y">
          {variant.presentations.map((presentation) => (
            <CatalogPresentationItem
              key={presentation.id}
              presentation={presentation}
              variantArchived={variantArchived}
              canManage={canManage}
              canReadCosts={canReadCosts}
              canManageStock={canManageStock}
              canReadStock={canReadStock}
              disabled={disabled}
              onChanged={onChanged}
              onNotFound={onNotFound}
            />
          ))}
        </ul>
      ) : null}
      {!showPresentations ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          {variant.presentations.length === 0
            ? "Esta variante todavía no tiene presentaciones."
            : `${variant.presentations.length} ${variant.presentations.length === 1 ? "presentación" : "presentaciones"}`}
        </p>
      ) : null}
    </article>
  );
}
