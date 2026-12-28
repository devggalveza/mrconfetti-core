import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import {
  ClassificationFormActions,
  ClassificationFormLayout,
  ClassificationFormLoading,
  ClassificationFormMissing,
  ClassificationReadOnlyNotice,
  classificationFormBreadcrumb,
} from "@/components/catalog-classification-form";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { FIELD_GRID_CLASS, FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import {
  CreateCatalogCategoryBodySchema,
  UpdateCatalogCategoryBodySchema,
  classificationCategoryQueryOptions,
  classificationCategoriesQueryOptions,
  classificationMutationFailure,
  classificationQueryFailure,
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

function CategoryForm({
  category,
  allCategories,
  canManage,
}: {
  category: CatalogCategory | null;
  allCategories: readonly CatalogCategory[];
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const mutation = useClassificationMutation(saveCategory);
  const [name, setName] = useState(category?.name ?? "");
  const [parentId, setParentId] = useState(category?.parentId ?? "");
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
  const [error, setError] = useState<string | null>(null);
  const editing = category !== null;
  const archived = category !== null && category.archivedAt !== null;
  const editable = canManage && !archived;
  const locked = mutation.isPending || !editable;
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
  const actionMessage = archived
    ? "La categoría está archivada y es de solo lectura."
    : !canManage
      ? "Solo tenés permiso para consultar la categoría."
      : mutation.isPending
        ? "Guardando la categoría…"
        : editing
          ? "Guardá los cambios para volver al listado."
          : "La categoría se crea al confirmar.";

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
        void navigate({ to: "/catalogo/categorias" });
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
      void navigate({ to: "/catalogo/categorias" });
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
      setError("La categoría ya no existe. Volvé al listado y recargá.");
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
    <form aria-label={title} noValidate className="space-y-6" onSubmit={handleSubmit}>
      {error ? <CatalogFormAlert message={error} /> : null}
      {archived ? (
        <ClassificationReadOnlyNotice>
          Esta categoría está archivada y es de solo lectura.
        </ClassificationReadOnlyNotice>
      ) : null}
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
      <div className={FIELD_GRID_CLASS}>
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
      <ClassificationFormActions
        message={actionMessage}
        submitLabel={editing ? "Guardar cambios" : "Crear categoría"}
        pendingLabel={editing ? "Guardando…" : "Creando…"}
        submitting={mutation.isPending}
        editable={editable}
        onCancel={() => {
          void navigate({ to: "/catalogo/categorias" });
        }}
      />
    </form>
  );
}

export function CategoryCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const categoriesQuery = useQuery({
    ...classificationCategoriesQueryOptions({}, queryClient),
    enabled: canManage,
  });
  const failure = categoriesQuery.isError
    ? classificationQueryFailure(categoriesQuery.error)
    : null;
  const isUnauthenticated = failure?.kind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const title = "Nueva categoría";
  const description = "Creá una categoría principal o una subcategoría de una existente.";
  const breadcrumb = classificationFormBreadcrumb("categories", title);

  if (!canManage) {
    return (
      <ClassificationFormLayout
        title={title}
        titleId="category-form-title"
        description={description}
        breadcrumb={breadcrumb}
      >
        <CatalogDenied message="No tenés permiso para crear categorías." />
      </ClassificationFormLayout>
    );
  }

  const loading = isUnauthenticated || categoriesQuery.isLoading;
  const denied = failure?.kind === "forbidden";
  const errored =
    failure !== null && failure.kind !== "unauthenticated" && failure.kind !== "forbidden";

  return (
    <ClassificationFormLayout
      title={title}
      titleId="category-form-title"
      description={description}
      breadcrumb={breadcrumb}
    >
      {loading ? <ClassificationFormLoading message="Cargando categorías…" /> : null}
      {!loading && denied ? (
        <CatalogDenied message="No tenés permiso para consultar las categorías." />
      ) : null}
      {!loading && !denied && errored ? (
        <CatalogRetry
          message="No pudimos cargar las categorías. Intentá nuevamente."
          onRetry={() => {
            void categoriesQuery.refetch();
          }}
        />
      ) : null}
      {!loading && !denied && !errored && categoriesQuery.data !== undefined ? (
        <CategoryForm category={null} allCategories={categoriesQuery.data} canManage={canManage} />
      ) : null}
    </ClassificationFormLayout>
  );
}

export function CategoryEditPage({ categoryId }: { categoryId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = useStaffProfile();
  const canRead = profile.capabilities.includes("catalog:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const categoryQuery = useQuery({
    ...classificationCategoryQueryOptions(categoryId, queryClient),
    enabled: canRead,
  });
  const categoriesQuery = useQuery({
    ...classificationCategoriesQueryOptions({}, queryClient),
    enabled: canRead,
  });
  const categoryFailure = categoryQuery.isError
    ? classificationQueryFailure(categoryQuery.error)
    : null;
  const categoriesFailure = categoriesQuery.isError
    ? classificationQueryFailure(categoriesQuery.error)
    : null;
  const isUnauthenticated =
    categoryFailure?.kind === "unauthenticated" || categoriesFailure?.kind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const denied =
    !canRead ||
    categoryFailure?.kind === "forbidden" ||
    categoriesFailure?.kind === "forbidden";
  const missing = categoryFailure?.kind === "not-found";
  const errored =
    (categoryFailure !== null &&
      categoryFailure.kind !== "unauthenticated" &&
      categoryFailure.kind !== "forbidden" &&
      categoryFailure.kind !== "not-found") ||
    (categoriesFailure !== null &&
      categoriesFailure.kind !== "unauthenticated" &&
      categoriesFailure.kind !== "forbidden" &&
      categoriesFailure.kind !== "not-found");
  const loading =
    isUnauthenticated ||
    (!denied && !missing && (categoryQuery.isLoading || categoriesQuery.isLoading));
  const ready =
    !loading &&
    !denied &&
    !missing &&
    !errored &&
    categoryQuery.data !== undefined &&
    categoriesQuery.data !== undefined;
  const title = "Editar categoría";
  const description =
    categoryQuery.data === undefined
      ? "Actualizá el nombre, el orden o la categoría padre de la categoría."
      : `Cambiá el nombre, el orden o la categoría padre de «${categoryQuery.data.name}».`;
  const breadcrumb = classificationFormBreadcrumb("categories", title);

  return (
    <ClassificationFormLayout
      title={title}
      titleId="category-form-title"
      description={description}
      breadcrumb={breadcrumb}
    >
      {loading ? <ClassificationFormLoading message="Cargando categoría…" /> : null}
      {!loading && denied ? (
        <CatalogDenied message="No tenés permiso para consultar las categorías." />
      ) : null}
      {!loading && !denied && missing ? (
        <ClassificationFormMissing message="No encontramos la categoría solicitada." />
      ) : null}
      {!loading && !denied && !missing && errored ? (
        <CatalogRetry
          message="No pudimos cargar la categoría. Intentá nuevamente."
          onRetry={() => {
            void categoryQuery.refetch();
            void categoriesQuery.refetch();
          }}
        />
      ) : null}
      {ready ? (
        <CategoryForm
          key={categoryQuery.data.id}
          category={categoryQuery.data}
          allCategories={categoriesQuery.data}
          canManage={canManage}
        />
      ) : null}
    </ClassificationFormLayout>
  );
}
