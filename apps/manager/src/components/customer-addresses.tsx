import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { CustomerUncertainResult } from "@/components/customer-states";
import { Button } from "@/components/ui/button";
import {
  AddCustomerAddressBodySchema,
  UpdateCustomerAddressBodySchema,
  addCustomerAddress,
  archiveCustomerAddress,
  customerConflictMessage,
  unarchiveCustomerAddress,
  updateCustomerAddress,
  type CustomerAddressResponse,
} from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

const UNCERTAIN_ADDRESS_ARCHIVE_MESSAGE =
  "No pudimos confirmar si la dirección quedó archivada. Reintentá; la operación es segura de repetir.";

const ADDRESS_ACTION_COPY = {
  archive: {
    trigger: "Archivar dirección",
    question: "¿Archivar esta dirección?",
    confirm: "Confirmar archivo",
    pending: "Archivando…",
    forbidden: "No tenés permiso para modificar direcciones.",
    unavailable: "No pudimos archivar la dirección. Intentá nuevamente.",
    uncertain: UNCERTAIN_ADDRESS_ARCHIVE_MESSAGE,
  },
  unarchive: {
    trigger: "Desarchivar dirección",
    question: "¿Desarchivar esta dirección?",
    confirm: "Confirmar desarchivo",
    pending: "Desarchivando…",
    forbidden: "No tenés permiso para desarchivar direcciones.",
    unavailable: "No pudimos desarchivar la dirección. Intentá nuevamente.",
    uncertain:
      "No pudimos confirmar si la dirección quedó desarchivada. Reintentá; la operación es segura de repetir.",
  },
};

type AddressValues = {
  addressLine: string;
  municipio: string;
  departamento: string;
  reference: string;
};

const EMPTY_ADDRESS: AddressValues = {
  addressLine: "",
  municipio: "",
  departamento: "",
  reference: "",
};

function addressLocation(address: {
  municipio: string | null;
  departamento: string | null;
}): string | null {
  const parts = [address.municipio, address.departamento].filter(
    (part): part is string => part !== null && part.length > 0,
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

function valuesFromAddress(address: CustomerAddressResponse): AddressValues {
  return {
    addressLine: address.addressLine,
    municipio: address.municipio ?? "",
    departamento: address.departamento ?? "",
    reference: address.reference ?? "",
  };
}

function bodyFromValues(values: AddressValues): {
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
} {
  return {
    addressLine: values.addressLine.trim(),
    municipio: values.municipio.trim().length > 0 ? values.municipio.trim() : null,
    departamento: values.departamento.trim().length > 0 ? values.departamento.trim() : null,
    reference: values.reference.trim().length > 0 ? values.reference.trim() : null,
  };
}

function AddAddressForm({
  customerId,
  onChanged,
  onNotFound,
  disabled,
}: {
  customerId: string;
  onChanged: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState<AddressValues>(EMPTY_ADDRESS);
  const [errors, setErrors] = useState<{ addressLine?: string; form?: string }>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || uncertain || disabled;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) {
      return;
    }
    setUncertain(false);
    if (values.addressLine.trim().length === 0) {
      setErrors({ addressLine: "Ingresá la dirección." });
      return;
    }
    const body = bodyFromValues(values);
    const validated = AddCustomerAddressBodySchema.safeParse(body);
    if (!validated.success) {
      setErrors({ form: "Revisá los datos de la dirección." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar la dirección. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await addCustomerAddress(API_BASE, customerId, validated.data);
    setSubmitting(false);
    if (result.ok) {
      setValues(EMPTY_ADDRESS);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para modificar direcciones." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos de la dirección." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: customerConflictMessage(result.failure.message) });
      return;
    }
    setUncertain(true);
  }

  return (
    <form
      aria-label="Agregar dirección de entrega"
      noValidate
      className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground"
      onSubmit={handleSubmit}
    >
      <h3 className="font-semibold">Agregar dirección</h3>
      {uncertain ? (
        <CustomerUncertainResult href="/clientes" linkLabel="Revisar los clientes" />
      ) : null}
      {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <label htmlFor="add-address-line" className={LABEL_CLASS}>
            Dirección
          </label>
          <input
            id="add-address-line"
            name="addressLine"
            type="text"
            autoComplete="off"
            value={values.addressLine}
            disabled={locked}
            aria-invalid={errors.addressLine ? "true" : undefined}
            aria-describedby={errors.addressLine ? "add-address-line-error" : undefined}
            onChange={(event) => {
              setValues({ ...values, addressLine: event.target.value });
              setErrors({});
            }}
            className={INPUT_CLASS}
          />
          {errors.addressLine ? (
            <p id="add-address-line-error" role="alert" className="text-sm text-destructive">
              {errors.addressLine}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <label htmlFor="add-address-municipio" className={LABEL_CLASS}>
            Municipio
          </label>
          <input
            id="add-address-municipio"
            name="municipio"
            type="text"
            autoComplete="off"
            value={values.municipio}
            disabled={locked}
            onChange={(event) => {
              setValues({ ...values, municipio: event.target.value });
              setErrors({});
            }}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="add-address-departamento" className={LABEL_CLASS}>
            Departamento
          </label>
          <input
            id="add-address-departamento"
            name="departamento"
            type="text"
            autoComplete="off"
            value={values.departamento}
            disabled={locked}
            onChange={(event) => {
              setValues({ ...values, departamento: event.target.value });
              setErrors({});
            }}
            className={INPUT_CLASS}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <label htmlFor="add-address-reference" className={LABEL_CLASS}>
            Referencia
          </label>
          <input
            id="add-address-reference"
            name="reference"
            type="text"
            autoComplete="off"
            value={values.reference}
            disabled={locked}
            onChange={(event) => {
              setValues({ ...values, reference: event.target.value });
              setErrors({});
            }}
            className={INPUT_CLASS}
          />
        </div>
      </div>
      <Button type="submit" variant="outline" className="min-h-10" disabled={locked}>
        {submitting ? "Agregando…" : "Agregar dirección"}
      </Button>
    </form>
  );
}

function AddressCard({
  customerId,
  address,
  editable,
  onChanged,
  onNotFound,
  disabled,
}: {
  customerId: string;
  address: CustomerAddressResponse;
  editable: boolean;
  onChanged: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<AddressValues>(() => valuesFromAddress(address));
  const [errors, setErrors] = useState<{ addressLine?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const [confirmAction, setConfirmAction] = useState(false);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionUncertain, setActionUncertain] = useState(false);
  const location = addressLocation(address);
  const active = address.archivedAt === null;
  const actionCopy = active ? ADDRESS_ACTION_COPY.archive : ADDRESS_ACTION_COPY.unarchive;
  const actionLocked = acting || disabled;

  function openEditor() {
    setValues(valuesFromAddress(address));
    setErrors({});
    setEditing(true);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    if (values.addressLine.trim().length === 0) {
      setErrors({ addressLine: "Ingresá la dirección." });
      return;
    }
    const body = bodyFromValues(values);
    const validated = UpdateCustomerAddressBodySchema.safeParse(body);
    if (!validated.success) {
      setErrors({ form: "Revisá los datos de la dirección." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar los cambios. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCustomerAddress(API_BASE, customerId, address.id, validated.data);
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
      setErrors({ form: "No tenés permiso para modificar direcciones." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos de la dirección." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: customerConflictMessage(result.failure.message) });
      return;
    }
    setErrors({ form: "No pudimos guardar los cambios. Intentá nuevamente." });
  }

  async function handleAction() {
    if (acting || disabled) {
      return;
    }
    if (!API_BASE) {
      setActionUncertain(false);
      setActionError(actionCopy.unavailable);
      return;
    }
    setActionError(null);
    setActionUncertain(false);
    setActing(true);
    const result = active
      ? await archiveCustomerAddress(API_BASE, customerId, address.id)
      : await unarchiveCustomerAddress(API_BASE, customerId, address.id);
    setActing(false);
    if (result.ok) {
      setConfirmAction(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setActionError(actionCopy.forbidden);
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setActionError("Revisá los datos de la dirección.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setActionError(customerConflictMessage(result.failure.message));
      return;
    }
    setActionUncertain(true);
  }

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{address.addressLine}</p>
            {!active ? (
              <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                Dirección archivada
              </span>
            ) : null}
          </div>
          {location ? <p className="text-sm text-muted-foreground">{location}</p> : null}
          {address.reference ? (
            <p className="text-sm text-muted-foreground">Referencia: {address.reference}</p>
          ) : null}
        </div>
        {editable && !editing ? (
          <div className="flex flex-wrap gap-2">
            {active ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={openEditor}
              >
                Editar dirección
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => {
                setActionError(null);
                setActionUncertain(false);
                setConfirmAction(true);
              }}
            >
              {actionCopy.trigger}
            </Button>
          </div>
        ) : null}
      </div>

      {editable && active && editing ? (
        <form noValidate className="space-y-3 border-t pt-3" onSubmit={handleSave}>
          {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor={`edit-address-line-${address.id}`} className={LABEL_CLASS}>
                Dirección
              </label>
              <input
                id={`edit-address-line-${address.id}`}
                name="addressLine"
                type="text"
                autoComplete="off"
                value={values.addressLine}
                disabled={locked}
                aria-invalid={errors.addressLine ? "true" : undefined}
                onChange={(event) => {
                  setValues({ ...values, addressLine: event.target.value });
                  setErrors({});
                }}
                className={INPUT_CLASS}
              />
              {errors.addressLine ? (
                <p role="alert" className="text-sm text-destructive">
                  {errors.addressLine}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <label htmlFor={`edit-address-municipio-${address.id}`} className={LABEL_CLASS}>
                Municipio
              </label>
              <input
                id={`edit-address-municipio-${address.id}`}
                name="municipio"
                type="text"
                autoComplete="off"
                value={values.municipio}
                disabled={locked}
                onChange={(event) => {
                  setValues({ ...values, municipio: event.target.value });
                  setErrors({});
                }}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor={`edit-address-departamento-${address.id}`} className={LABEL_CLASS}>
                Departamento
              </label>
              <input
                id={`edit-address-departamento-${address.id}`}
                name="departamento"
                type="text"
                autoComplete="off"
                value={values.departamento}
                disabled={locked}
                onChange={(event) => {
                  setValues({ ...values, departamento: event.target.value });
                  setErrors({});
                }}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor={`edit-address-reference-${address.id}`} className={LABEL_CLASS}>
                Referencia
              </label>
              <input
                id={`edit-address-reference-${address.id}`}
                name="reference"
                type="text"
                autoComplete="off"
                value={values.reference}
                disabled={locked}
                onChange={(event) => {
                  setValues({ ...values, reference: event.target.value });
                  setErrors({});
                }}
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" size="sm" disabled={locked}>
              {submitting ? "Guardando…" : "Guardar dirección"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => {
                setEditing(false);
                setErrors({});
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}

      {editable && confirmAction ? (
        <div
          className="space-y-3 rounded-lg border px-3 py-3"
          role="group"
          aria-label={actionCopy.trigger}
        >
          <p className="text-sm">{actionCopy.question}</p>
          {actionUncertain ? (
            <CatalogFormAlert message={actionCopy.uncertain} />
          ) : actionError ? (
            <CatalogFormAlert message={actionError} />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={active ? "destructive" : "default"}
              size="sm"
              disabled={actionLocked}
              onClick={() => {
                void handleAction();
              }}
            >
              {acting ? actionCopy.pending : actionUncertain ? "Reintentar" : actionCopy.confirm}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={acting}
              onClick={() => {
                const wasUncertain = actionUncertain;
                setConfirmAction(false);
                setActionError(null);
                setActionUncertain(false);
                if (wasUncertain) {
                  onChanged();
                }
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function CustomerAddresses({
  customerId,
  addresses,
  editable,
  onChanged,
  onNotFound,
  disabled,
}: {
  customerId: string;
  addresses: CustomerAddressResponse[];
  editable: boolean;
  onChanged: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  return (
    <section aria-labelledby="customer-addresses-title" className="space-y-4">
      <h2 id="customer-addresses-title" className="font-semibold">
        Direcciones de entrega
      </h2>
      {addresses.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Este cliente todavía no tiene direcciones de entrega.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              customerId={customerId}
              address={address}
              editable={editable}
              onChanged={onChanged}
              onNotFound={onNotFound}
              disabled={disabled}
            />
          ))}
        </ul>
      )}
      {editable ? (
        <AddAddressForm
          customerId={customerId}
          onChanged={onChanged}
          onNotFound={onNotFound}
          disabled={disabled}
        />
      ) : null}
    </section>
  );
}
