import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import {
  RecordInventoryMovementBodySchema,
  parseQuantityInput,
  recordInventoryMovement,
  type InventoryAdjustmentDirection,
  type InventoryMovementResponse,
  type RecordInventoryMovementBody,
} from "@/lib/inventory-api";
import { useInventoryIdempotency } from "@/lib/inventory-idempotency";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

const UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se registró el movimiento. Reintentá; la misma clave evita duplicados.";

const DISCARD_CONFIRMATION =
  "El movimiento anterior puede haberse registrado igual. ¿Descartar y empezar de nuevo?";

type FormErrors = {
  quantity?: string;
  reason?: string;
  form?: string;
};

type MovementFormKind = "receipt" | "adjustment";

type StockCheckState = "idle" | "checking" | "checked" | "failed";

function conflictMessageFor(message: string | null): string {
  if (message === "Adjustment would move on-hand stock below reserved stock") {
    return "El ajuste dejaría el stock por debajo de lo reservado.";
  }
  if (message === "Idempotency key already used with a different request") {
    return "Ya usamos esta clave de idempotencia para otro movimiento. Cambiá los datos para registrar uno nuevo.";
  }
  if (message === "Conflict") {
    return "Otro cambio se guardó al mismo tiempo; intentá de nuevo.";
  }
  return "No pudimos registrar el movimiento. Intentá nuevamente.";
}

export function InventoryMovementForm({
  presentationId,
  onRecorded,
  onNotFound,
  onCheckStock,
}: {
  presentationId: string;
  onRecorded: (movement: InventoryMovementResponse) => void;
  onNotFound: () => void;
  onCheckStock: () => Promise<boolean>;
}) {
  const navigate = useNavigate();
  const [kind, setKind] = useState<MovementFormKind>("receipt");
  const [direction, setDirection] = useState<InventoryAdjustmentDirection>("increase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [archivedConflict, setArchivedConflict] = useState(false);
  const [stockCheck, setStockCheck] = useState<StockCheckState>("idle");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const idempotency = useInventoryIdempotency<RecordInventoryMovementBody>();
  const formRef = useRef<HTMLFormElement>(null);
  const hashScrolledRef = useRef(false);

  useEffect(() => {
    if (hashScrolledRef.current) {
      return;
    }
    hashScrolledRef.current = true;
    if (window.location.hash !== "#movimiento") {
      return;
    }
    formRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const fieldsLocked = submitting || uncertain || archivedConflict;

  function currentKey(): string {
    return idempotency.currentKey();
  }

  function startNewIntent() {
    idempotency.startNewIntent();
    setUncertain(false);
    setStockCheck("idle");
    setConfirmDiscard(false);
    setSuccess(false);
  }

  function resetAfterDiscard() {
    startNewIntent();
    setErrors({});
    setKind("receipt");
    setDirection("increase");
    setQuantity("");
    setReason("");
  }

  async function sendMovement(body: RecordInventoryMovementBody, key: string) {
    idempotency.beginAttempt();
    setErrors({});
    setSubmitting(true);
    const result = await recordInventoryMovement(API_BASE ?? "", presentationId, body, key);
    idempotency.endAttempt();
    setSubmitting(false);
    if (result.ok) {
      idempotency.settleSuccess();
      setUncertain(false);
      setArchivedConflict(false);
      setStockCheck("idle");
      setConfirmDiscard(false);
      setSuccess(true);
      setKind("receipt");
      setDirection("increase");
      setQuantity("");
      setReason("");
      onRecorded(result.data);
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      idempotency.clearPending();
      setUncertain(false);
      setErrors({ form: "No tenés permiso para registrar movimientos." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      idempotency.clearPending();
      setUncertain(false);
      setErrors({ form: "Revisá los datos del movimiento." });
      return;
    }
    if (result.failure.kind === "conflict") {
      idempotency.clearPending();
      setUncertain(false);
      if (result.failure.message === "Catalog presentation is archived") {
        setArchivedConflict(true);
        setErrors({
          form: "La presentación está archivada y no admite movimientos de stock.",
        });
        return;
      }
      if (result.failure.message === "Idempotency key already used with a different request") {
        idempotency.clearKey();
      }
      setErrors({ form: conflictMessageFor(result.failure.message) });
      return;
    }
    setUncertain(true);
    setStockCheck("idle");
    setConfirmDiscard(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || idempotency.isInFlight() || stockCheck === "checking") {
      return;
    }
    if (uncertain) {
      const pending = idempotency.pendingIntent();
      if (pending === null) {
        return;
      }
      await sendMovement(pending.body, pending.key);
      return;
    }
    setSuccess(false);
    const nextErrors: FormErrors = {};
    const parsedQuantity = parseQuantityInput(quantity);
    if (parsedQuantity === null) {
      nextErrors.quantity = "Ingresá una cantidad entera mayor a 0.";
    }
    const trimmedReason = reason.trim();
    if (kind === "adjustment" && trimmedReason.length === 0) {
      nextErrors.reason = "Ingresá el motivo del ajuste.";
    }
    if (nextErrors.quantity || nextErrors.reason) {
      setErrors(nextErrors);
      return;
    }
    const quantityValue = parsedQuantity ?? 0;
    const bodyInput =
      kind === "adjustment"
        ? { kind, quantity: quantityValue, direction, reason: trimmedReason }
        : trimmedReason.length > 0
          ? { kind, quantity: quantityValue, reason: trimmedReason }
          : { kind, quantity: quantityValue };
    const validated = RecordInventoryMovementBodySchema.safeParse(bodyInput);
    if (!validated.success) {
      setErrors({ form: "Revisá los datos del movimiento." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos registrar el movimiento. Intentá nuevamente." });
      return;
    }
    const key = currentKey();
    idempotency.rememberPending(key, validated.data);
    await sendMovement(validated.data, key);
  }

  async function handleCheckStock() {
    if (idempotency.isInFlight() || submitting || stockCheck === "checking") {
      return;
    }
    const checkGeneration = idempotency.generation();
    setStockCheck("checking");
    const ok = await onCheckStock();
    if (checkGeneration !== idempotency.generation() || idempotency.isInFlight()) {
      setStockCheck("idle");
      return;
    }
    setStockCheck(ok ? "checked" : "failed");
  }

  return (
    <form
      ref={formRef}
      id="movimiento"
      aria-label="Registrar movimiento"
      noValidate
      className="scroll-mt-16 space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
      onSubmit={handleSubmit}
    >
      <h2 className="font-semibold">Registrar movimiento</h2>
      {success ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-600/30 bg-emerald-600/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300"
        >
          Movimiento registrado.
        </p>
      ) : null}
      {uncertain ? <CatalogFormAlert message={UNCERTAIN_MESSAGE} /> : null}
      {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="movement-kind" className={LABEL_CLASS}>
            Tipo de movimiento
          </label>
          <select
            id="movement-kind"
            name="kind"
            value={kind}
            disabled={fieldsLocked}
            onChange={(event) => {
              if (uncertain) {
                return;
              }
              setKind(event.target.value as MovementFormKind);
              setErrors({});
              startNewIntent();
            }}
            className={INPUT_CLASS}
          >
            <option value="receipt">Recepción</option>
            <option value="adjustment">Ajuste</option>
          </select>
        </div>
        {kind === "adjustment" ? (
          <div className="space-y-2">
            <label htmlFor="movement-direction" className={LABEL_CLASS}>
              Dirección del ajuste
            </label>
            <select
              id="movement-direction"
              name="direction"
              value={direction}
              disabled={fieldsLocked}
              onChange={(event) => {
                if (uncertain) {
                  return;
                }
                setDirection(event.target.value as InventoryAdjustmentDirection);
                setErrors({});
                startNewIntent();
              }}
              className={INPUT_CLASS}
            >
              <option value="increase">Aumentar</option>
              <option value="decrease">Disminuir</option>
            </select>
          </div>
        ) : null}
        <div className="space-y-2">
          <label htmlFor="movement-quantity" className={LABEL_CLASS}>
            Cantidad
          </label>
          <input
            id="movement-quantity"
            name="quantity"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={quantity}
            disabled={fieldsLocked}
            aria-invalid={errors.quantity ? "true" : undefined}
            aria-describedby={errors.quantity ? "movement-quantity-error" : undefined}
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
          {errors.quantity ? (
            <p id="movement-quantity-error" role="alert" className="text-sm text-destructive">
              {errors.quantity}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <label htmlFor="movement-reason" className={LABEL_CLASS}>
            Motivo
          </label>
          <input
            id="movement-reason"
            name="reason"
            type="text"
            autoComplete="off"
            value={reason}
            disabled={fieldsLocked}
            aria-invalid={errors.reason ? "true" : undefined}
            aria-describedby={errors.reason ? "movement-reason-error" : undefined}
            onChange={(event) => {
              if (uncertain) {
                return;
              }
              setReason(event.target.value);
              setErrors({});
              startNewIntent();
            }}
            className={INPUT_CLASS}
          />
          {errors.reason ? (
            <p id="movement-reason-error" role="alert" className="text-sm text-destructive">
              {errors.reason}
            </p>
          ) : null}
        </div>
      </div>
      {uncertain ? (
        <div className="space-y-3 rounded-lg border px-3 py-3">
          {stockCheck === "checked" ? (
            confirmDiscard ? (
              <div className="space-y-2" role="group" aria-label="Confirmar descarte">
                <p className="text-sm">{DISCARD_CONFIRMATION}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-10"
                    disabled={submitting}
                    onClick={resetAfterDiscard}
                  >
                    Confirmar descarte
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10"
                    disabled={submitting}
                    onClick={() => setConfirmDiscard(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                disabled={submitting}
                onClick={() => setConfirmDiscard(true)}
              >
                Descartar y empezar de nuevo
              </Button>
            )
          ) : (
            <div className="space-y-2">
              {stockCheck === "failed" ? (
                <CatalogFormAlert message="No pudimos revisar el stock actual. Intentá nuevamente." />
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                disabled={submitting || stockCheck === "checking"}
                onClick={() => {
                  void handleCheckStock();
                }}
              >
                {stockCheck === "checking" ? "Revisando stock…" : "Revisar stock actual"}
              </Button>
            </div>
          )}
        </div>
      ) : null}
      {archivedConflict ? null : (
        <Button
          type="submit"
          className="min-h-10"
          disabled={submitting || stockCheck === "checking"}
        >
          {submitting
            ? "Registrando…"
            : uncertain
              ? "Reintentar movimiento"
              : "Registrar movimiento"}
        </Button>
      )}
    </form>
  );
}
