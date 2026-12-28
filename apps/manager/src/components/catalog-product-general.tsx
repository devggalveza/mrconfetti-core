import { useNavigate } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import {
  UpdateCatalogProductBodySchema,
  catalogConflictCopy,
  updateCatalogProduct,
  type CatalogProductResponse,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";
import { cn } from "@/lib/utils";

const STATUS_DIRTY_MESSAGE = "Guardá el nombre del producto antes de cambiar el estado.";

function ProductStatusField({
  id,
  archived,
  disabled,
  error,
  onChange,
}: {
  id: string;
  archived: boolean;
  disabled: boolean;
  error: string | undefined;
  onChange: (archived: boolean) => void;
}) {
  const errorId = `${id}-error`;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        Estado
      </label>
      <div className="relative">
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-1/2 left-3 size-2 -translate-y-1/2 rounded-full",
            archived ? "bg-muted-foreground" : "bg-success-solid",
          )}
        />
        <select
          id={id}
          name="status"
          value={archived ? "archived" : "active"}
          disabled={disabled}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value === "archived")}
          className={cn(FIELD_INPUT_CLASS, "appearance-none pr-9 pl-7")}
        >
          <option value="active">Activo</option>
          <option value="archived">Archivado</option>
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CatalogProductGeneral({
  product,
  canManage,
  disabled,
  onChanged,
  onNotFound,
}: {
  product: CatalogProductResponse;
  canManage: boolean;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const archived = product.archivedAt !== null;
  const [name, setName] = useState(product.name);
  const [errors, setErrors] = useState<{ name?: string; status?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const dirty = name !== product.name;
  const nameId = `edit-product-${product.id}-name`;
  const statusId = `edit-product-${product.id}-status`;
  const nameErrorId = `${nameId}-error`;
  const editable = canManage && !archived;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting || !editable) {
      return;
    }
    const parsed = UpdateCatalogProductBodySchema.safeParse({ name });
    if (!parsed.success) {
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos guardar el nombre del producto. Intentá nuevamente." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await updateCatalogProduct(API_BASE, product.id, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setName(parsed.data.name);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setErrors({ form: "No tenés permiso para editar productos." });
      return;
    }
    if (result.failure.kind === "not-found") {
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá el nombre del producto." });
      return;
    }
    if (result.failure.kind === "conflict") {
      setErrors({ form: catalogConflictCopy(result.failure.message) });
      return;
    }
    setErrors({ form: "No pudimos guardar el nombre del producto. Intentá nuevamente." });
  }

  function resetName() {
    setName(product.name);
    setErrors({});
  }

  function handleStatusChange(nextArchived: boolean, openConfirm: () => void) {
    if (nextArchived === archived) {
      return;
    }
    if (dirty) {
      setErrors({ status: STATUS_DIRTY_MESSAGE });
      return;
    }
    setErrors((current) => ({ ...current, status: undefined }));
    openConfirm();
  }

  return (
    <form
      aria-label="Datos del producto"
      noValidate
      className="space-y-6"
      onSubmit={handleSubmit}
    >
      {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="space-y-2">
          <label htmlFor={nameId} className={FIELD_LABEL_CLASS}>
            Nombre del producto
            <span aria-hidden="true" className="text-destructive">
              {" "}
              *
            </span>
          </label>
          <input
            id={nameId}
            name="name"
            type="text"
            autoComplete="off"
            value={name}
            disabled={locked || !editable}
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? nameErrorId : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setErrors({});
            }}
            className={FIELD_INPUT_CLASS}
          />
          {errors.name ? (
            <p id={nameErrorId} role="alert" className="text-sm text-destructive">
              {errors.name}
            </p>
          ) : null}
        </div>
        {canManage ? (
          <CatalogArchiveAction
            target="product"
            id={product.id}
            archived={archived}
            disabled={disabled || submitting}
            onChanged={onChanged}
            onNotFound={onNotFound}
            trigger={({ open, disabled: actionDisabled }) => (
              <ProductStatusField
                id={statusId}
                archived={archived}
                disabled={actionDisabled || submitting}
                error={errors.status}
                onChange={(nextArchived) => handleStatusChange(nextArchived, open)}
              />
            )}
          />
        ) : (
          <ProductStatusField
            id={statusId}
            archived={archived}
            disabled
            error={undefined}
            onChange={() => {}}
          />
        )}
      </div>
      {editable ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={submitting}
            onClick={resetName}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            className="min-h-11"
            disabled={locked || submitting}
          >
            {submitting ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
