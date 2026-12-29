import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import {
  OpenInventoryPackageBodySchema,
  openInventoryPackage,
  parseQuantityInput,
  type InventoryStockResponse,
  type OpenInventoryPackageBody,
} from "@/lib/inventory-api";
import { useInventoryIdempotency } from "@/lib/inventory-idempotency";
import {
  looseUnitTargets,
  type OpeningCatalogState,
  type OpeningTarget,
} from "@/lib/inventory-package-opening";
import { openingEffectText, quantityUnit } from "@/lib/inventory-quantity";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

const UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se registró la apertura. Reintentá; la misma clave evita duplicados.";

type FormErrors = {
  target?: string;
  quantity?: string;
  form?: string;
};

function targetOptionLabel(target: OpeningTarget, multiple: boolean): string {
  const base = "Unidades sueltas · 1 unidad";
  if (!multiple) {
    return base;
  }
  return `${base} · Se vende completo: ${target.soldOnlyComplete ? "Sí" : "No"}`;
}

function openingInvalidMessage(message: string | null): string {
  if (message === "Opening target must differ from the source presentation") {
    return "El destino debe ser distinto de la presentación de origen.";
  }
  if (
    message === "Opening target must belong to the same variant as the source presentation"
  ) {
    return "La presentación de destino debe ser de la misma variante.";
  }
  if (
    message ===
    "Opening target must be a loose units presentation with one unit per presentation"
  ) {
    return "La presentación de destino debe ser de unidades sueltas con una unidad por presentación.";
  }
  if (message === "Package opening units exceed the safe integer range") {
    return "La apertura supera el rango seguro de unidades.";
  }
  return "Revisá los datos de la apertura.";
}

function openingConflictMessage(message: string | null): string {
  if (message === "Catalog presentation is archived") {
    return "La presentación está archivada y no admite movimientos de stock.";
  }
  if (message === "Source presentation cannot be opened") {
    return "Esta presentación no se puede abrir.";
  }
  if (message === "Available stock cannot cover the package opening") {
    return "El stock disponible no alcanza para abrir esa cantidad de paquetes.";
  }
  if (message === "Idempotency key already used with a different request") {
    return "Ya usamos esta clave de idempotencia para otra operación. Cambiá los datos para registrar una apertura nueva.";
  }
  if (message === "Conflict") {
    return "Otro cambio se guardó al mismo tiempo; intentá de nuevo.";
  }
  return "No pudimos registrar la apertura. Intentá nuevamente.";
}

export function InventoryPackageOpeningForm({
  presentationId,
  stock,
  catalogState,
  canReadCatalog,
  onRetryCatalog,
  onCheckStock,
  onRecorded,
  onNotFound,
}: {
  presentationId: string;
  stock: InventoryStockResponse;
  catalogState: OpeningCatalogState;
  canReadCatalog: boolean;
  onRetryCatalog: () => void;
  onCheckStock: () => Promise<boolean>;
  onRecorded: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState("");
  const [chosenTargetId, setChosenTargetId] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [archivedConflict, setArchivedConflict] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotency = useInventoryIdempotency<OpenInventoryPackageBody>();

  const targets =
    catalogState.phase === "ready"
      ? looseUnitTargets(catalogState.product, stock.variantId)
      : [];
  const selectedTargetId =
    targets.length === 1
      ? (targets[0]?.id ?? "")
      : targets.some((target) => target.id === chosenTargetId)
        ? chosenTargetId
        : "";
  const parsedQuantity = parseQuantityInput(quantity);
  const preview =
    parsedQuantity !== null && parsedQuantity <= stock.available
      ? openingEffectText(parsedQuantity, stock)
      : null;
  const noAvailable = stock.available === 0;
  const fieldsLocked = submitting || uncertain || archivedConflict;
  const availableUnit = quantityUnit(stock.available, stock).unit;

  function currentKey(): string {
    return idempotency.currentKey();
  }

  function startNewIntent() {
    idempotency.startNewIntent();
    setUncertain(false);
    setSuccess(null);
  }

  async function sendOpening(body: OpenInventoryPackageBody, key: string) {
    idempotency.beginAttempt();
    setErrors({});
    setSubmitting(true);
    const result = await openInventoryPackage(API_BASE ?? "", presentationId, body, key);
    idempotency.endAttempt();
    setSubmitting(false);
    if (result.ok) {
      idempotency.settleSuccess();
      setUncertain(false);
      setArchivedConflict(false);
      setSuccess(
        `Apertura registrada: ${openingEffectText(result.data.packagesOpened, stock)}.`,
      );
      setQuantity("");
      setChosenTargetId("");
      onRecorded();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      idempotency.clearPending();
      setUncertain(false);
      setErrors({ form: "No tenés permiso para abrir paquetes." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      idempotency.clearPending();
      setUncertain(false);
      setErrors({ form: openingInvalidMessage(result.failure.message) });
      return;
    }
    if (result.failure.kind === "conflict") {
      idempotency.clearPending();
      setUncertain(false);
      if (result.failure.message === "Catalog presentation is archived") {
        setArchivedConflict(true);
        setErrors({ form: openingConflictMessage(result.failure.message) });
        return;
      }
      if (result.failure.message === "Idempotency key already used with a different request") {
        idempotency.clearKey();
      }
      if (result.failure.message === "Available stock cannot cover the package opening") {
        setErrors({ form: openingConflictMessage(result.failure.message) });
        void onCheckStock();
        return;
      }
      setErrors({ form: openingConflictMessage(result.failure.message) });
      return;
    }
    setUncertain(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || idempotency.isInFlight() || archivedConflict) {
      return;
    }
    if (uncertain) {
      const pending = idempotency.pendingIntent();
      if (pending === null) {
        return;
      }
      await sendOpening(pending.body, pending.key);
      return;
    }
    setSuccess(null);
    const nextErrors: FormErrors = {};
    const quantityValue = parseQuantityInput(quantity);
    if (quantityValue === null) {
      nextErrors.quantity = "Ingresá una cantidad entera mayor a 0.";
    } else if (quantityValue > stock.available) {
      nextErrors.quantity = `Solo hay ${stock.available} ${availableUnit} ${
        stock.available === 1 ? "disponible" : "disponibles"
      } para abrir.`;
    }
    if (selectedTargetId.length === 0) {
      nextErrors.target = "Elegí la presentación de destino.";
    }
    if (nextErrors.quantity || nextErrors.target) {
      setErrors(nextErrors);
      return;
    }
    const validated = OpenInventoryPackageBodySchema.safeParse({
      targetPresentationId: selectedTargetId,
      quantity: quantityValue,
    });
    if (!validated.success) {
      setErrors({ form: "Revisá los datos de la apertura." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos registrar la apertura. Intentá nuevamente." });
      return;
    }
    const key = currentKey();
    idempotency.rememberPending(key, validated.data);
    await sendOpening(validated.data, key);
  }

  return (
    <form
      aria-label="Abrir paquetes"
      noValidate
      className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
      onSubmit={handleSubmit}
    >
      <h2 className="font-semibold">Abrir paquetes</h2>
      {success ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success"
        >
          {success}
        </p>
      ) : null}
      {uncertain ? <CatalogFormAlert message={UNCERTAIN_MESSAGE} /> : null}
      {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
      {!canReadCatalog ? (
        <CatalogDenied message="No tenés permiso para consultar el catálogo y elegir el destino de la apertura." />
      ) : null}
      {canReadCatalog &&
      (catalogState.phase === "idle" || catalogState.phase === "loading") ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando presentaciones de destino…
        </p>
      ) : null}
      {canReadCatalog && catalogState.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el catálogo y elegir el destino de la apertura." />
      ) : null}
      {canReadCatalog && catalogState.phase === "error" ? (
        <CatalogRetry
          message="No se pudieron cargar las presentaciones de destino. Intentá nuevamente."
          onRetry={onRetryCatalog}
        />
      ) : null}
      {canReadCatalog && catalogState.phase === "ready" && targets.length === 0 ? (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            Esta variante necesita una presentación de unidades sueltas de 1 unidad en el
            catálogo para abrir paquetes.
          </p>
          <Link
            to="/catalogo/$productId"
            params={{ productId: stock.productId }}
            className="font-medium text-primary underline underline-offset-4"
          >
            Ver producto en el catálogo
          </Link>
        </div>
      ) : null}
      {canReadCatalog && catalogState.phase === "ready" && targets.length > 0 ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="opening-target" className={LABEL_CLASS}>
                Presentación de destino
              </label>
              <select
                id="opening-target"
                name="targetPresentationId"
                value={selectedTargetId}
                disabled={fieldsLocked}
                aria-invalid={errors.target ? "true" : undefined}
                aria-describedby={errors.target ? "opening-target-error" : undefined}
                onChange={(event) => {
                  if (uncertain) {
                    return;
                  }
                  setChosenTargetId(event.target.value);
                  setErrors({});
                  startNewIntent();
                }}
                className={INPUT_CLASS}
              >
                {targets.length > 1 ? <option value="">Elegí una presentación</option> : null}
                {targets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {targetOptionLabel(target, targets.length > 1)}
                  </option>
                ))}
              </select>
              {errors.target ? (
                <p id="opening-target-error" role="alert" className="text-sm text-destructive">
                  {errors.target}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <label htmlFor="opening-quantity" className={LABEL_CLASS}>
                Paquetes a abrir
              </label>
              <input
                id="opening-quantity"
                name="quantity"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={quantity}
                disabled={fieldsLocked || noAvailable}
                aria-invalid={errors.quantity ? "true" : undefined}
                aria-describedby={
                  errors.quantity ? "opening-quantity-error" : "opening-quantity-hint"
                }
                onChange={(event) => {
                  if (uncertain) {
                    return;
                  }
                  setQuantity(event.target.value);
                  setErrors({});
                  startNewIntent();
                }}
                className={INPUT_CLASS}
              />
              <p id="opening-quantity-hint" className="text-sm text-muted-foreground">
                {noAvailable
                  ? "No hay paquetes disponibles para abrir."
                  : `Disponible para abrir: ${stock.available} ${availableUnit}.`}
              </p>
              {errors.quantity ? (
                <p
                  id="opening-quantity-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.quantity}
                </p>
              ) : null}
            </div>
          </div>
          {preview ? (
            <p
              aria-live="polite"
              className="rounded-lg border border-border bg-muted px-3 py-2 text-sm"
            >
              {preview}.
            </p>
          ) : null}
          {archivedConflict ? null : (
            <Button
              type="submit"
              className="min-h-10"
              disabled={submitting || (!uncertain && noAvailable)}
            >
              {submitting
                ? "Abriendo…"
                : uncertain
                  ? "Reintentar apertura"
                  : "Abrir paquetes"}
            </Button>
          )}
        </>
      ) : null}
    </form>
  );
}
