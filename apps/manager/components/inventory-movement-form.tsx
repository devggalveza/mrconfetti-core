"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import {
  RecordInventoryMovementBodySchema,
  parseQuantityInput,
  recordInventoryMovement,
  type InventoryAdjustmentDirection,
  type InventoryMovementResponse,
} from "@/lib/inventory-api";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

const UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se registró el movimiento. Reintentá; la misma clave evita duplicados.";

type FormErrors = {
  quantity?: string;
  reason?: string;
  form?: string;
};

type MovementFormKind = "receipt" | "adjustment";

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
}: {
  presentationId: string;
  onRecorded: (movement: InventoryMovementResponse) => void;
  onNotFound: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<MovementFormKind>("receipt");
  const [direction, setDirection] = useState<InventoryAdjustmentDirection>("increase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const keyRef = useRef<string | null>(null);

  function currentKey(): string {
    if (keyRef.current === null) {
      keyRef.current = crypto.randomUUID();
    }
    return keyRef.current;
  }

  function startNewIntent() {
    keyRef.current = null;
    setUncertain(false);
    setSuccess(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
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
    setErrors({});
    setSubmitting(true);
    const result = await recordInventoryMovement(
      API_BASE,
      presentationId,
      validated.data,
      currentKey(),
    );
    setSubmitting(false);
    if (result.ok) {
      keyRef.current = null;
      setUncertain(false);
      setSuccess(true);
      setKind("receipt");
      setDirection("increase");
      setQuantity("");
      setReason("");
      onRecorded(result.data);
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para registrar movimientos." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos del movimiento." });
      return;
    }
    if (result.failure.kind === "conflict") {
      if (result.failure.message === "Idempotency key already used with a different request") {
        keyRef.current = null;
      }
      setErrors({ form: conflictMessageFor(result.failure.message) });
      return;
    }
    setUncertain(true);
  }

  return (
    <form
      aria-label="Registrar movimiento"
      noValidate
      className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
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
            disabled={submitting}
            onChange={(event) => {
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
              disabled={submitting}
              onChange={(event) => {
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
            disabled={submitting}
            aria-invalid={errors.quantity ? "true" : undefined}
            aria-describedby={errors.quantity ? "movement-quantity-error" : undefined}
            onChange={(event) => {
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
            disabled={submitting}
            aria-invalid={errors.reason ? "true" : undefined}
            aria-describedby={errors.reason ? "movement-reason-error" : undefined}
            onChange={(event) => {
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
      <Button type="submit" className="min-h-10" disabled={submitting}>
        {submitting
          ? "Registrando…"
          : uncertain
            ? "Reintentar movimiento"
            : "Registrar movimiento"}
      </Button>
    </form>
  );
}
