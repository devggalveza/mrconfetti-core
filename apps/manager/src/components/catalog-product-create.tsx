import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogUncertainResult,
} from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import {
  CreateCatalogProductBodySchema,
  createCatalogProduct,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type FormErrors = {
  name?: string;
  form?: string;
};

export function CatalogProductCreate() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const breadcrumb = [
    { label: "Inicio", to: "/" as const },
    { label: "Catálogo", to: "/catalogo" as const },
    { label: "Nuevo producto" },
  ];

  if (!canManage) {
    return (
      <section aria-labelledby="new-product-title" className="max-w-xl space-y-4">
        <PageHeader
          title="Nuevo producto"
          titleId="new-product-title"
          description="Después de crearlo podrás cargar sus variantes y presentaciones."
          breadcrumb={breadcrumb}
        />
        <CatalogDenied message="No tenés permiso para crear productos." />
      </section>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setUncertain(false);
    const parsed = CreateCatalogProductBodySchema.safeParse({ name });
    if (!parsed.success) {
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos crear el producto. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await createCatalogProduct(API_BASE, parsed.data);
    if (result.ok) {
      void navigate({ to: "/catalogo/$productId", params: { productId: result.data.id } });
      return;
    }
    setSubmitting(false);
    if (result.failure.kind === "invalid") {
      setErrors({ name: "Revisá el nombre del producto." });
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para crear productos." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." });
      return;
    }
    setUncertain(true);
  }

  return (
    <section aria-labelledby="new-product-title" className="max-w-xl space-y-6">
      <PageHeader
        title="Nuevo producto"
        titleId="new-product-title"
        description="Después de crearlo podrás cargar sus variantes y presentaciones."
        breadcrumb={breadcrumb}
      />
      <Stepper
        step={1}
        totalSteps={2}
        title="Datos del producto"
        description="Ingresá el nombre para crear el producto y continuar con sus variantes."
        titleId="product-step-title"
      />
      <form noValidate className="space-y-4" onSubmit={handleSubmit}>
        {uncertain ? <CatalogUncertainResult /> : null}
        {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
        <div className="space-y-2">
          <label htmlFor="product-name" className="text-sm font-medium">
            Nombre del producto
          </label>
          <input
            id="product-name"
            name="name"
            type="text"
            autoComplete="off"
            value={name}
            disabled={submitting}
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? "product-name-error" : undefined}
            onChange={(event) => setName(event.target.value)}
            className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
          />
          {errors.name ? (
            <p id="product-name-error" role="alert" className="text-sm text-destructive">
              {errors.name}
            </p>
          ) : null}
        </div>
        <Button type="submit" className="min-h-11" disabled={submitting}>
          {submitting ? "Creando…" : "Crear producto"}
        </Button>
      </form>
    </section>
  );
}
