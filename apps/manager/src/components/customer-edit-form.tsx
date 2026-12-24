import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import {
  UpdateCustomerBodySchema,
  customerConflictMessage,
  updateCustomer,
  type CustomerDetailResponse,
  type CustomerTaxIdType,
  type CustomerType,
  type UpdateCustomerBody,
} from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";

const LABEL_CLASS = "text-sm font-medium";

type FormErrors = {
  name?: string;
  taxId?: string;
  form?: string;
};

export function CustomerEditForm({
  customer,
  onSaved,
  onNotFound,
  disabled,
}: {
  customer: CustomerDetailResponse;
  onSaved: () => void;
  onNotFound: () => void;
  disabled: boolean;
}) {
  const navigate = useNavigate();
  const [type, setType] = useState<CustomerType>(customer.type);
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [taxIdType, setTaxIdType] = useState<CustomerTaxIdType>(customer.taxIdType);
  const [taxId, setTaxId] = useState(customer.taxId ?? "");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) {
      return;
    }
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const trimmedTaxId = taxId.trim();
    if (trimmedName.length === 0) {
      nextErrors.name = "Ingresá el nombre del cliente.";
    }
    if (taxIdType === "nit" && trimmedTaxId.length === 0) {
      nextErrors.taxId = "Ingresá el NIT del cliente.";
    }
    if (nextErrors.name || nextErrors.taxId) {
      setErrors(nextErrors);
      return;
    }
    const trimmedPhone = phone.trim();
    const body: UpdateCustomerBody = {
      type,
      name: trimmedName,
      phone: trimmedPhone.length > 0 ? trimmedPhone : null,
      taxIdType,
      taxId: taxIdType === "nit" ? trimmedTaxId : null,
    };
    const validated = UpdateCustomerBodySchema.safeParse(body);
    if (!validated.success) {
      setErrors({ form: "Revisá los datos del cliente." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar los cambios. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCustomer(API_BASE, customer.id, validated.data);
    setSubmitting(false);
    if (result.ok) {
      onSaved();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para editar clientes." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos del cliente." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: customerConflictMessage(result.failure.message) });
      return;
    }
    setErrors({ form: "No pudimos guardar los cambios. Intentá nuevamente." });
  }

  return (
    <section aria-labelledby="edit-customer-title" className="space-y-4">
      <h2 id="edit-customer-title" className="font-semibold">
        Editar cliente
      </h2>
      <form noValidate className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground" onSubmit={handleSubmit}>
        {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="edit-customer-type" className={LABEL_CLASS}>
              Tipo de cliente
            </label>
            <select
              id="edit-customer-type"
              name="type"
              value={type}
              disabled={locked}
              onChange={(event) => setType(event.target.value as CustomerType)}
              className={INPUT_CLASS}
            >
              <option value="individual">Persona</option>
              <option value="business">Empresa</option>
            </select>
          </div>
          <div className="space-y-2">
            <label htmlFor="edit-customer-tax-id-type" className={LABEL_CLASS}>
              Tipo de identificación
            </label>
            <select
              id="edit-customer-tax-id-type"
              name="taxIdType"
              value={taxIdType}
              disabled={locked}
              onChange={(event) => {
                const next = event.target.value as CustomerTaxIdType;
                setTaxIdType(next);
                setErrors({});
                if (next === "consumidor_final") {
                  setTaxId("");
                }
              }}
              className={INPUT_CLASS}
            >
              <option value="consumidor_final">Consumidor final</option>
              <option value="nit">NIT</option>
            </select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <label htmlFor="edit-customer-name" className={LABEL_CLASS}>
              Nombre
            </label>
            <input
              id="edit-customer-name"
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={locked}
              aria-invalid={errors.name ? "true" : undefined}
              aria-describedby={errors.name ? "edit-customer-name-error" : undefined}
              onChange={(event) => setName(event.target.value)}
              className={INPUT_CLASS}
            />
            {errors.name ? (
              <p id="edit-customer-name-error" role="alert" className="text-sm text-destructive">
                {errors.name}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <label htmlFor="edit-customer-phone" className={LABEL_CLASS}>
              Teléfono
            </label>
            <input
              id="edit-customer-phone"
              name="phone"
              type="text"
              autoComplete="off"
              value={phone}
              disabled={locked}
              onChange={(event) => setPhone(event.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          {taxIdType === "nit" ? (
            <div className="space-y-2">
              <label htmlFor="edit-customer-tax-id" className={LABEL_CLASS}>
                NIT
              </label>
              <input
                id="edit-customer-tax-id"
                name="taxId"
                type="text"
                autoComplete="off"
                value={taxId}
                disabled={locked}
                aria-invalid={errors.taxId ? "true" : undefined}
                aria-describedby={errors.taxId ? "edit-customer-tax-id-error" : undefined}
                onChange={(event) => setTaxId(event.target.value)}
                className={INPUT_CLASS}
              />
              {errors.taxId ? (
                <p id="edit-customer-tax-id-error" role="alert" className="text-sm text-destructive">
                  {errors.taxId}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <Button type="submit" className="min-h-10" disabled={locked}>
          {submitting ? "Guardando…" : "Guardar cambios"}
        </Button>
      </form>
    </section>
  );
}
