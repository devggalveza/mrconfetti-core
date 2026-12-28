import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { FormModal, FormModalActions } from "@/components/ui/modal";
import {
  CreateCatalogCategoryBodySchema,
  UpdateCatalogCategoryBodySchema,
  classificationMutationFailure,
  createClassificationCategory,
  updateClassificationCategory,
  useClassificationMutation,
  type CatalogCategory,
  type CreateCatalogCategoryBody,
  type UpdateCatalogCategoryBody,
} from "@/lib/catalog-classification";
import {
  categoryHasChildren,
  categoryParentOptions,
  classificationConflictCopy,
} from "@/lib/catalog-classification-model";

type CategorySaveVariables =
  | { mode: "create"; body: CreateCatalogCategoryBody }
  | { mode: "edit"; id: string; body: UpdateCatalogCategoryBody };

function saveCategory(base: string, variables: CategorySaveVariables) {
  return variables.mode === "create"
    ? createClassificationCategory(base, variables.body)
    : updateClassificationCategory(base, variables.id, variables.body);
}

export function CategoryFormModal({
  category,
  allCategories,
  onClose,
}: {
  category: CatalogCategory | null;
  allCategories: readonly CatalogCategory[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const mutation = useClassificationMutation(saveCategory);
  const [name, setName] = useState(category?.name ?? "");
  const [parentId, setParentId] = useState(category?.parentId ?? "");
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
  const [error, setError] = useState<string | null>(null);
  const editing = category !== null;
  const locked = mutation.isPending;
  const title = editing ? "Editar categoría" : "Nueva categoría";
  const formId = editing ? `catalog-category-${category.id}` : "catalog-category-new";
  const nameId = `${formId}-name`;
  const parentIdField = `${formId}-parent`;
  const orderId = `${formId}-order`;
  const parentHelpId = `${formId}-parent-help`;
  const hasChildren = editing && categoryHasChildren(allCategories, category.id);
  const selectableParents = categoryParentOptions(allCategories, category?.id);
  const currentParent =
    category?.parentId != null
      ? allCategories.find((item) => item.id === category.parentId)
      : undefined;
  const parents =
    currentParent && !selectableParents.some((item) => item.id === currentParent.id)
      ? [currentParent, ...selectableParents]
      : selectableParents;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) {
      return;
    }
    setError(null);
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setError("Ingresá el nombre de la categoría.");
      return;
    }
    const orderText = sortOrder.trim();
    const parsedOrder = Number(orderText);
    if (orderText.length === 0 || !/^\d+$/.test(orderText) || !Number.isSafeInteger(parsedOrder)) {
      setError("Ingresá un orden mayor o igual a 0.");
      return;
    }
    const body = {
      name: trimmedName,
      parentId: parentId.length > 0 ? parentId : null,
      sortOrder: parsedOrder,
    };
    if (category === null) {
      const parsed = CreateCatalogCategoryBodySchema.safeParse(body);
      if (!parsed.success) {
        setError("Revisá los datos de la categoría.");
        return;
      }
      try {
        await mutation.mutateAsync({ mode: "create", body: parsed.data });
        onClose();
      } catch (caught) {
        handleFailure(caught);
      }
      return;
    }
    const parsed = UpdateCatalogCategoryBodySchema.safeParse(body);
    if (!parsed.success) {
      setError("Revisá los datos de la categoría.");
      return;
    }
    try {
      await mutation.mutateAsync({ mode: "edit", id: category.id, body: parsed.data });
      onClose();
    } catch (caught) {
      handleFailure(caught);
    }
  }

  function handleFailure(caught: unknown) {
    const failure = classificationMutationFailure(caught);
    if (failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (failure.kind === "forbidden") {
      setError(
        editing
          ? "No tenés permiso para editar categorías."
          : "No tenés permiso para crear categorías.",
      );
      return;
    }
    if (failure.kind === "not-found") {
      setError("La categoría ya no existe. Cerrá y recargá el listado.");
      return;
    }
    if (failure.kind === "invalid") {
      const message = (failure.message ?? "").toLowerCase();
      setError(
        message.includes("parent") || message.includes("cycle")
          ? "La categoría padre no es válida: solo se permiten dos niveles."
          : "Revisá los datos de la categoría.",
      );
      return;
    }
    if (failure.kind === "conflict") {
      setError(classificationConflictCopy(failure.message));
      return;
    }
    setError("No pudimos confirmar si se guardó la categoría; revisá el listado antes de reintentar.");
  }

  return (
    <FormModal
      open
      title={title}
      description={
        editing
          ? `Cambiá el nombre, el orden o la categoría padre de «${category.name}».`
          : "Creá una categoría principal o una subcategoría de una existente."
      }
      submitting={locked}
      onClose={onClose}
    >
      <form aria-label={title} noValidate className="space-y-5" onSubmit={handleSubmit}>
        {error ? <CatalogFormAlert message={error} /> : null}
        <div className="space-y-2">
          <label htmlFor={nameId} className={FIELD_LABEL_CLASS}>
            Nombre de la categoría
          </label>
          <input
            id={nameId}
            name="name"
            type="text"
            autoComplete="off"
            value={name}
            disabled={locked}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            className={FIELD_INPUT_CLASS}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor={parentIdField} className={FIELD_LABEL_CLASS}>
              Categoría padre
            </label>
            <select
              id={parentIdField}
              name="parentId"
              value={parentId}
              disabled={locked || hasChildren}
              aria-describedby={parentHelpId}
              onChange={(event) => {
                setParentId(event.target.value);
                setError(null);
              }}
              className={FIELD_INPUT_CLASS}
            >
              <option value="">Sin categoría padre</option>
              {parents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <p id={parentHelpId} className="text-xs text-muted-foreground">
              {hasChildren
                ? "No podés cambiar la categoría padre mientras tenga subcategorías."
                : "Solo puede depender de una categoría principal."}
            </p>
          </div>
          <div className="space-y-2">
            <label htmlFor={orderId} className={FIELD_LABEL_CLASS}>
              Orden
            </label>
            <input
              id={orderId}
              name="sortOrder"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={sortOrder}
              disabled={locked}
              onChange={(event) => {
                setSortOrder(event.target.value);
                setError(null);
              }}
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </div>
        <FormModalActions
          submitLabel={editing ? "Guardar cambios" : "Crear categoría"}
          pendingLabel={editing ? "Guardando…" : "Creando…"}
          submitting={locked}
          onCancel={onClose}
        />
      </form>
    </FormModal>
  );
}
