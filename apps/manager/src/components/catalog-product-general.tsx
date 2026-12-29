import { useNavigate } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import type { FormEvent } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { CatalogClassificationFields } from "@/components/catalog-classification-fields";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import { useUpdateCatalogProduct } from "@/hooks/use-catalog-mutations";
import {
  UpdateCatalogProductBodySchema,
  catalogConflictCopy,
  type CatalogProductResponse,
  type UpdateCatalogProductBody,
} from "@/lib/catalog-api";
import { useClassification } from "@/lib/catalog-classification";
import { catalogMutationFailure } from "@/lib/catalog-mutations";
import { API_BASE } from "@/lib/server-api";
import { cn } from "@/lib/utils";

type ProductGeneralErrors = {
  name?: string;
  status?: string;
  form?: string;
};

type ProductGeneralFields = {
  name: string;
  categoryId: string | null;
  tagIds: string[];
  errors: ProductGeneralErrors;
};

const NAME_STATUS_DIRTY_MESSAGE = "Guardá el nombre del producto antes de cambiar el estado.";
const STATUS_DIRTY_MESSAGE = "Guardá los cambios del producto antes de cambiar el estado.";

function sameTagIds(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) {
    return false;
  }
  const expected = new Set(second);
  return first.every((id) => expected.has(id));
}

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
  const classification = useClassification();
  const currentCategoryId = product.category?.id ?? null;
  const currentTagIds = (product.tags ?? []).map((tag) => tag.id);
  const form = useCatalogFormStore<ProductGeneralFields>(() => ({
    name: product.name,
    categoryId: currentCategoryId,
    tagIds: currentTagIds,
    errors: {},
  }));
  const name = useCatalogFormValue(form, (state) => state.name);
  const categoryId = useCatalogFormValue(form, (state) => state.categoryId);
  const tagIds = useCatalogFormValue(form, (state) => state.tagIds);
  const errors = useCatalogFormValue(form, (state) => state.errors);
  const updateProduct = useUpdateCatalogProduct();
  const submitting = updateProduct.isPending;
  const locked = submitting || disabled;
  const nameChanged = name !== product.name;
  const categoryChanged = categoryId !== currentCategoryId;
  const tagsChanged = !sameTagIds(tagIds, currentTagIds);
  const dirty = nameChanged || categoryChanged || tagsChanged;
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
      form.getState().setFields({ errors: { name: "Ingresá un nombre para el producto." } });
      return;
    }
    if (!API_BASE) {
      form.getState().setFields({
        errors: { form: "No pudimos guardar el nombre del producto. Intentá nuevamente." },
      });
      return;
    }
    const body: UpdateCatalogProductBody = {};
    if (nameChanged || (!categoryChanged && !tagsChanged)) {
      body.name = parsed.data.name;
    }
    if (categoryChanged) {
      body.categoryId = categoryId;
    }
    if (tagsChanged) {
      body.tagIds = [...tagIds];
    }
    const parsedBody = UpdateCatalogProductBodySchema.safeParse(body);
    if (!parsedBody.success) {
      form.getState().setFields({ errors: { form: "Revisá los datos del producto." } });
      return;
    }
    form.getState().setFields({ errors: {} });
    try {
      await updateProduct.mutateAsync({ productId: product.id, body: parsedBody.data });
      form.getState().setFields({
        name: parsedBody.data.name ?? name,
        categoryId,
        tagIds: [...tagIds],
        errors: {},
      });
      onChanged();
    } catch (error) {
      const failure = catalogMutationFailure(error);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        form.getState().setFields({ errors: { form: "No tenés permiso para editar productos." } });
        return;
      }
      if (failure.kind === "not-found") {
        onNotFound();
        return;
      }
      if (failure.kind === "invalid") {
        form.getState().setFields({ errors: { form: "Revisá el nombre del producto." } });
        return;
      }
      if (failure.kind === "conflict") {
        form.getState().setFields({ errors: { form: catalogConflictCopy(failure.message) } });
        return;
      }
      form.getState().setFields({
        errors: { form: "No pudimos guardar el nombre del producto. Intentá nuevamente." },
      });
    }
  }

  function resetName() {
    form.getState().reset({
      name: product.name,
      categoryId: currentCategoryId,
      tagIds: currentTagIds,
    });
  }

  function handleStatusChange(nextArchived: boolean, openConfirm: () => void) {
    if (nextArchived === archived) {
      return;
    }
    if (dirty) {
      form.getState().setFields({
        errors: { status: nameChanged ? NAME_STATUS_DIRTY_MESSAGE : STATUS_DIRTY_MESSAGE },
      });
      return;
    }
    const current = form.getState().errors;
    form.getState().setFields({ errors: { ...current, status: undefined } });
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
              form.getState().setFields({ name: event.target.value, errors: {} });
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
      <div className="border-t pt-6">
        <CatalogClassificationFields
          idPrefix={`edit-product-${product.id}`}
          classification={classification}
          categoryId={categoryId}
          tagIds={tagIds}
          knownCategories={product.category ? [product.category] : []}
          knownTags={product.tags ?? []}
          disabled={locked || !editable}
          onCategoryChange={(nextCategoryId) => {
            form.getState().setFields({ categoryId: nextCategoryId, errors: {} });
          }}
          onTagIdsChange={(nextTagIds) => {
            form.getState().setFields({ tagIds: nextTagIds, errors: {} });
          }}
        />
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
