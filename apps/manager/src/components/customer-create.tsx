import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert } from "@/components/catalog-states";
import { CustomerUncertainResult } from "@/components/customer-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  CreateCustomerBodySchema,
  createCustomer,
  type CreateCustomerBody,
  type CustomerTaxIdType,
  type CustomerType,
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

export function CustomerCreate() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("customers:manage");
  const [type, setType] = useState<CustomerType>("individual");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [taxIdType, setTaxIdType] = useState<CustomerTaxIdType>("consumidor_final");
  const [taxId, setTaxId] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const breadcrumb = [
    { label: "Inicio", to: "/" as const },
    { label: "Clientes", to: "/clientes" as const },
    { label: "Nuevo cliente" },
  ];

  if (!canManage) {
    return (
      <section aria-labelledby="new-customer-title" className="max-w-xl space-y-4">
        <PageHeader
          title="Nuevo cliente"
          titleId="new-customer-title"
          description="Cargá los datos para registrar un cliente nuevo."
          breadcrumb={breadcrumb}
        />
        <CatalogDenied message="No tenés permiso para crear clientes." />
      </section>
    );
  }

  const locked = submitting || uncertain;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) {
      return;
    }
    setUncertain(false);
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
    const body: CreateCustomerBody =
      taxIdType === "nit"
        ? {
            type,
            name: trimmedName,
            phone: trimmedPhone.length > 0 ? trimmedPhone : null,
            taxIdType: "nit",
            taxId: trimmedTaxId,
          }
        : {
            type,
            name: trimmedName,
            phone: trimmedPhone.length > 0 ? trimmedPhone : null,
            taxIdType: "consumidor_final",
            taxId: null,
          };
    const validated = CreateCustomerBodySchema.safeParse(body);
    if (!validated.success) {
      setErrors({ form: "Revisá los datos del cliente." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos crear el cliente. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await createCustomer(API_BASE, validated.data);
    setSubmitting(false);
    if (result.ok) {
      void navigate({ to: "/clientes/$customerId", params: { customerId: result.data.id } });
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para crear clientes." });
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá los datos del cliente." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." });
      return;
    }
    setUncertain(true);
  }

  return (
    <section aria-labelledby="new-customer-title" className="max-w-xl space-y-6">
      <PageHeader
        title="Nuevo cliente"
        titleId="new-customer-title"
        description="Cargá los datos para registrar un cliente nuevo."
        breadcrumb={breadcrumb}
      />
      <form noValidate className="space-y-4" onSubmit={handleSubmit}>
        {uncertain ? (
          <CustomerUncertainResult href="/clientes" linkLabel="Revisar los clientes" />
        ) : null}
        {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="customer-type" className={LABEL_CLASS}>
              Tipo de cliente
            </label>
            <select
              id="customer-type"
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
            <label htmlFor="customer-tax-id-type" className={LABEL_CLASS}>
              Tipo de identificación
            </label>
            <select
              id="customer-tax-id-type"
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
            <label htmlFor="customer-name" className={LABEL_CLASS}>
              Nombre
            </label>
            <input
              id="customer-name"
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={locked}
              aria-invalid={errors.name ? "true" : undefined}
              aria-describedby={errors.name ? "customer-name-error" : undefined}
              onChange={(event) => setName(event.target.value)}
              className={INPUT_CLASS}
            />
            {errors.name ? (
              <p id="customer-name-error" role="alert" className="text-sm text-destructive">
                {errors.name}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <label htmlFor="customer-phone" className={LABEL_CLASS}>
              Teléfono
            </label>
            <input
              id="customer-phone"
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
              <label htmlFor="customer-tax-id" className={LABEL_CLASS}>
                NIT
              </label>
              <input
                id="customer-tax-id"
                name="taxId"
                type="text"
                autoComplete="off"
                value={taxId}
                disabled={locked}
                aria-invalid={errors.taxId ? "true" : undefined}
                aria-describedby={errors.taxId ? "customer-tax-id-error" : undefined}
                onChange={(event) => setTaxId(event.target.value)}
                className={INPUT_CLASS}
              />
              {errors.taxId ? (
                <p id="customer-tax-id-error" role="alert" className="text-sm text-destructive">
                  {errors.taxId}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <Button type="submit" className="min-h-11" disabled={locked}>
          {submitting ? "Creando…" : "Crear cliente"}
        </Button>
      </form>
    </section>
  );
}
