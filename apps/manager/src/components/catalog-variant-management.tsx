import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { PresentationEditForm, VariantAttributesForm } from "@/components/catalog-edit-forms";
import { CatalogFormAlert, CatalogUncertainResult } from "@/components/catalog-states";
import { DataTableCell } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  CATALOG_DUPLICATE_PRESENTATION_MESSAGE,
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  UpdateCatalogPresentationPricesBodySchema,
  addCatalogPresentation,
  addCatalogVariant,
  catalogArchivedConflictCopy,
  centavosToInputValue,
  formatQuetzales,
  parseQuetzalesInput,
  presentationCost,
  updateCatalogPresentationPrices,
  type CatalogPackagingType,
  type CatalogPresentationResponse,
  type CatalogVariantResponse,
  type UpdateCatalogPresentationPricesBody,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

type VariantValues = {
  size: string;
  color: string;
  design: string;
  material: string;
};

const EMPTY_VARIANT: VariantValues = {
  size: "",
  color: "",
  design: "",
  material: "",
};

export function AddCatalogVariantForm({
  productId,
  onChanged,
}: {
  productId: string;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState<VariantValues>(EMPTY_VARIANT);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setUncertain(false);
    const parsed = AddCatalogVariantBodySchema.safeParse({
      size: values.size.trim() || undefined,
      color: values.color.trim() || undefined,
      design: values.design.trim() || undefined,
      material: values.material.trim() || undefined,
    });
    if (!parsed.success) {
      setError("Revisá los datos de la variante.");
      return;
    }
    if (!API_BASE) {
      setError("No pudimos guardar la variante. Intentá nuevamente.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await addCatalogVariant(API_BASE, productId, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setValues(EMPTY_VARIANT);
      onChanged();
      return;
    }
    if (result.failure.kind === "conflict") {
      const archivedCopy = catalogArchivedConflictCopy(result.failure.message);
      setError(
        archivedCopy ??
          (result.failure.message === CATALOG_DUPLICATE_VARIANT_MESSAGE
            ? "Ya existe una variante con esa combinación para este producto."
            : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
      );
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá los datos de la variante.");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError("No tenés permiso para modificar el catálogo.");
      return;
    }
    setUncertain(true);
  }

  function updateField(field: keyof VariantValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  return (
    <form
      aria-label="Agregar variante"
      noValidate
      className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
      onSubmit={handleSubmit}
    >
      <h2 className="font-semibold">Agregar variante</h2>
      {uncertain ? <CatalogUncertainResult /> : null}
      {error ? <CatalogFormAlert message={error} /> : null}
      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="variant-size" className={LABEL_CLASS}>
            Talla
          </label>
          <input
            id="variant-size"
            name="size"
            type="text"
            autoComplete="off"
            value={values.size}
            disabled={submitting}
            onChange={(event) => updateField("size", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="variant-color" className={LABEL_CLASS}>
            Color
          </label>
          <input
            id="variant-color"
            name="color"
            type="text"
            autoComplete="off"
            value={values.color}
            disabled={submitting}
            onChange={(event) => updateField("color", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="variant-design" className={LABEL_CLASS}>
            Diseño
          </label>
          <input
            id="variant-design"
            name="design"
            type="text"
            autoComplete="off"
            value={values.design}
            disabled={submitting}
            onChange={(event) => updateField("design", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="variant-material" className={LABEL_CLASS}>
            Material
          </label>
          <input
            id="variant-material"
            name="material"
            type="text"
            autoComplete="off"
            value={values.material}
            disabled={submitting}
            onChange={(event) => updateField("material", event.target.value)}
            className={INPUT_CLASS}
          />
        </div>
      </div>
      <Button type="submit" className="min-h-10" disabled={submitting}>
        {submitting ? "Agregando…" : "Agregar variante"}
      </Button>
    </form>
  );
}

function AddCatalogPresentationForm({
  variantId,
  onChanged,
}: {
  variantId: string;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [packagingType, setPackagingType] = useState<CatalogPackagingType>("closed_packaging");
  const [units, setUnits] = useState("1");
  const [soldOnlyComplete, setSoldOnlyComplete] = useState(false);
  const [unitsError, setUnitsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
      setUnitsError("Ingresá una cantidad de unidades mayor a 0.");
      return;
    }
    if (!API_BASE) {
      setError("No pudimos guardar la presentación. Intentá nuevamente.");
      return;
    }
    setUnitsError(null);
    setError(null);
    setSubmitting(true);
    const result = await addCatalogPresentation(API_BASE, variantId, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setPackagingType("closed_packaging");
      setUnits("1");
      setSoldOnlyComplete(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "conflict") {
      const archivedCopy = catalogArchivedConflictCopy(result.failure.message);
      setError(
        archivedCopy ??
          (result.failure.message === CATALOG_DUPLICATE_PRESENTATION_MESSAGE
            ? "Ya existe una presentación con esa combinación para esta variante."
            : CATALOG_NEUTRAL_CONFLICT_MESSAGE),
      );
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá los datos de la presentación.");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError("No tenés permiso para modificar el catálogo.");
      return;
    }
    setUncertain(true);
  }

  return (
    <form
      aria-label={`Agregar presentación para variante ${variantId}`}
      noValidate
      className="space-y-3 rounded-lg border border-dashed p-3"
      onSubmit={handleSubmit}
    >
      {uncertain ? <CatalogUncertainResult /> : null}
      {error ? <CatalogFormAlert message={error} /> : null}
      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor={packagingId} className={LABEL_CLASS}>
            Tipo de presentación
          </label>
          <select
            id={packagingId}
            name="packagingType"
            value={packagingType}
            disabled={submitting}
            onChange={(event) => setPackagingType(event.target.value as CatalogPackagingType)}
            className={INPUT_CLASS}
          >
            <option value="closed_packaging">Empaque cerrado</option>
            <option value="loose_units">Unidades sueltas</option>
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor={unitsId} className={LABEL_CLASS}>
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
            onChange={(event) => setUnits(event.target.value)}
            className={INPUT_CLASS}
          />
          {unitsError ? (
            <p id={`${unitsId}-error`} className="text-sm text-destructive">
              {unitsError}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input
          id={soldOnlyId}
          name="soldOnlyComplete"
          type="checkbox"
          checked={soldOnlyComplete}
          disabled={submitting}
          onChange={(event) => setSoldOnlyComplete(event.target.checked)}
          className="size-4 rounded border border-input accent-primary"
        />
        <label htmlFor={soldOnlyId} className={LABEL_CLASS}>
          Se vende completo
        </label>
      </div>
      <Button type="submit" variant="outline" size="sm" disabled={submitting}>
        {submitting ? "Agregando…" : "Agregar presentación"}
      </Button>
    </form>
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
  const [editing, setEditing] = useState(false);
  const [sellingInput, setSellingInput] = useState(
    centavosToInputValue(presentation.sellingPriceCentavos),
  );
  const [costInput, setCostInput] = useState("");
  const [errors, setErrors] = useState<{ selling?: string; cost?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;

  const currentCost = presentationCost(presentation, canReadCosts);

  function openEditor() {
    setSellingInput(centavosToInputValue(presentation.sellingPriceCentavos));
    setCostInput(
      canReadCosts && typeof currentCost === "number" ? centavosToInputValue(currentCost) : "",
    );
    setErrors({});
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
      setErrors(nextErrors);
      return;
    }
    const validated = UpdateCatalogPresentationPricesBodySchema.safeParse(body);
    if (!validated.success) {
      setErrors({ form: "Ingresá al menos un precio para actualizar." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar los precios. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCatalogPresentationPrices(
      API_BASE,
      presentation.id,
      validated.data,
    );
    setSubmitting(false);
    if (result.ok) {
      setEditing(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los precios ingresados." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: catalogArchivedConflictCopy(result.failure.message) ?? CATALOG_NEUTRAL_CONFLICT_MESSAGE });
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para modificar precios." });
      return;
    }
    setErrors({ form: "No pudimos guardar los precios. Intentá nuevamente." });
  }

  if (!editing) {
    return (
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={openEditor}>
        Editar precios
      </Button>
    );
  }

  return (
    <form noValidate aria-label="Editar precios" className="mt-3 space-y-3 border-t pt-3" onSubmit={handleSubmit}>
      {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor={`selling-${presentation.id}`} className={LABEL_CLASS}>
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
            onChange={(event) => setSellingInput(event.target.value)}
            className={INPUT_CLASS}
          />
          {errors.selling ? (
            <p id={`selling-${presentation.id}-error`} className="text-sm text-destructive">
              {errors.selling}
            </p>
          ) : null}
        </div>
        {canReadCosts ? (
          <div className="space-y-2">
            <label htmlFor={`cost-${presentation.id}`} className={LABEL_CLASS}>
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
              onChange={(event) => setCostInput(event.target.value)}
              className={INPUT_CLASS}
            />
            {errors.cost ? (
              <p id={`cost-${presentation.id}-error`} className="text-sm text-destructive">
                {errors.cost}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={locked}>
          {submitting ? "Guardando…" : "Guardar precios"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={submitting}
          onClick={() => setEditing(false)}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function CatalogVariantRow({
  variant,
  productArchived,
  canManage,
  canReadCosts,
  disabled,
  onChanged,
  onNotFound,
}: {
  variant: CatalogVariantResponse;
  productArchived: boolean;
  canManage: boolean;
  canReadCosts: boolean;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const attributes = [
    variant.size ? `Talla: ${variant.size}` : null,
    variant.color ? `Color: ${variant.color}` : null,
    variant.design ? `Diseño: ${variant.design}` : null,
    variant.material ? `Material: ${variant.material}` : null,
  ].filter((item): item is string => item !== null);
  const variantArchived = productArchived || variant.archivedAt !== null;

  return (
    <tr>
      <th
        scope="row"
        className="min-w-56 px-3 py-3.5 text-left align-top font-medium text-foreground"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p id={`variant-${variant.id}-title`} className="font-semibold">
              {attributes.length > 0 ? attributes.join(" · ") : "Variante sin atributos"}
            </p>
            {variantArchived ? (
              <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                Variante archivada
              </span>
            ) : null}
          </div>
          {canManage && !variantArchived ? (
            <VariantAttributesForm
              variant={variant}
              disabled={disabled}
              onChanged={onChanged}
              onNotFound={onNotFound}
            />
          ) : null}
          {canManage && !productArchived ? (
            <CatalogArchiveAction
              target="variant"
              id={variant.id}
              archived={variant.archivedAt !== null}
              disabled={disabled}
              onChanged={onChanged}
              onNotFound={onNotFound}
            />
          ) : null}
        </div>
      </th>
      <DataTableCell className="min-w-80 align-top">
        <div className="space-y-4">
          {variant.presentations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Esta variante todavía no tiene presentaciones.
            </p>
          ) : (
            <ul className="space-y-3">
              {variant.presentations.map((presentation) => {
                const packagingLabel =
                  presentation.packagingType === "closed_packaging"
                    ? "Empaque cerrado"
                    : "Unidades sueltas";
                const cost = presentationCost(presentation, canReadCosts);
                const presentationArchived = variantArchived || presentation.archivedAt !== null;
                return (
                  <li
                    key={presentation.id}
                    className="rounded-lg border bg-background px-3 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">
                          {packagingLabel} · {presentation.unitsPerPresentation} unidades
                        </p>
                        {presentationArchived ? (
                          <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                            Presentación archivada
                          </span>
                        ) : null}
                      </div>
                      {canManage && !variantArchived ? (
                        <CatalogArchiveAction
                          target="presentation"
                          id={presentation.id}
                          archived={presentation.archivedAt !== null}
                          disabled={disabled}
                          onChanged={onChanged}
                          onNotFound={onNotFound}
                        />
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                      <p>Se vende completo: {presentation.soldOnlyComplete ? "Sí" : "No"}</p>
                      {cost !== undefined ? (
                        <p>{cost === null ? "Sin costo" : `Costo: ${formatQuetzales(cost)}`}</p>
                      ) : null}
                    </div>
                    <p className="mt-1">
                      {presentation.sellingPriceCentavos === null
                        ? "Sin precio de venta"
                        : `Precio de venta: ${formatQuetzales(presentation.sellingPriceCentavos)}`}
                    </p>
                    {canManage && !presentationArchived ? (
                      <PresentationEditForm
                        presentation={presentation}
                        disabled={disabled}
                        onChanged={onChanged}
                        onNotFound={onNotFound}
                      />
                    ) : null}
                    {canManage && !presentationArchived ? (
                      <PresentationPriceEditor
                        presentation={presentation}
                        canReadCosts={canReadCosts}
                        disabled={disabled}
                        onChanged={onChanged}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {canManage && !variantArchived ? (
            <AddCatalogPresentationForm variantId={variant.id} onChanged={onChanged} />
          ) : null}
        </div>
      </DataTableCell>
    </tr>
  );
}
