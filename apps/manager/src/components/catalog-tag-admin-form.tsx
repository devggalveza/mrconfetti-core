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
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import {
  CatalogTagBodySchema,
  classificationMutationFailure,
  classificationQueryFailure,
  classificationTagsQueryOptions,
  createClassificationTag,
  updateClassificationTag,
  useClassificationMutation,
  type CatalogTag,
} from "@/lib/catalog-classification";
import { classificationConflictCopy } from "@/lib/catalog-classification-model";

type TagSaveVariables =
  | { mode: "create"; body: { name: string } }
  | { mode: "edit"; id: string; body: { name: string } };

function saveTag(base: string, variables: TagSaveVariables) {
  return variables.mode === "create"
    ? createClassificationTag(base, variables.body)
    : updateClassificationTag(base, variables.id, variables.body);
}

function TagForm({
  tag,
  canManage,
}: {
  tag: CatalogTag | null;
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const mutation = useClassificationMutation(saveTag);
  const [name, setName] = useState(tag?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const editing = tag !== null;
  const archived = tag !== null && tag.archivedAt !== null;
  const editable = canManage && !archived;
  const locked = mutation.isPending || !editable;
  const title = editing ? "Editar etiqueta" : "Nueva etiqueta";
  const nameId = editing ? `catalog-tag-${tag.id}-name` : "catalog-tag-new-name";
  const actionMessage = archived
    ? "La etiqueta está archivada y es de solo lectura."
    : !canManage
      ? "Solo tenés permiso para consultar la etiqueta."
      : mutation.isPending
        ? "Guardando la etiqueta…"
        : editing
          ? "Guardá los cambios para volver al listado."
          : "La etiqueta se crea al confirmar.";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) {
      return;
    }
    setError(null);
    const parsed = CatalogTagBodySchema.safeParse({ name });
    if (!parsed.success) {
      setError("Ingresá el nombre de la etiqueta.");
      return;
    }
    try {
      if (tag === null) {
        await mutation.mutateAsync({ mode: "create", body: parsed.data });
      } else {
        await mutation.mutateAsync({ mode: "edit", id: tag.id, body: parsed.data });
      }
      void navigate({ to: "/catalogo/etiquetas" });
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
          ? "No tenés permiso para editar etiquetas."
          : "No tenés permiso para crear etiquetas.",
      );
      return;
    }
    if (failure.kind === "not-found") {
      setError("La etiqueta ya no existe. Volvé al listado y recargá.");
      return;
    }
    if (failure.kind === "invalid") {
      setError("Revisá los datos de la etiqueta.");
      return;
    }
    if (failure.kind === "conflict") {
      setError(classificationConflictCopy(failure.message));
      return;
    }
    setError("No pudimos confirmar si se guardó la etiqueta; revisá el listado antes de reintentar.");
  }

  return (
    <form aria-label={title} noValidate className="space-y-6" onSubmit={handleSubmit}>
      {error ? <CatalogFormAlert message={error} /> : null}
      {archived ? (
        <ClassificationReadOnlyNotice>
          Esta etiqueta está archivada y es de solo lectura.
        </ClassificationReadOnlyNotice>
      ) : null}
      <div className="space-y-2">
        <label htmlFor={nameId} className={FIELD_LABEL_CLASS}>
          Nombre de la etiqueta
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
      <ClassificationFormActions
        message={actionMessage}
        submitLabel={editing ? "Guardar cambios" : "Crear etiqueta"}
        pendingLabel={editing ? "Guardando…" : "Creando…"}
        submitting={mutation.isPending}
        editable={editable}
        onCancel={() => {
          void navigate({ to: "/catalogo/etiquetas" });
        }}
      />
    </form>
  );
}

export function TagCreatePage() {
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const title = "Nueva etiqueta";
  const description = "Creá una etiqueta para agrupar productos del catálogo.";
  const breadcrumb = classificationFormBreadcrumb("tags", title);

  return (
    <ClassificationFormLayout
      title={title}
      titleId="tag-form-title"
      description={description}
      breadcrumb={breadcrumb}
    >
      {canManage ? (
        <TagForm tag={null} canManage={canManage} />
      ) : (
        <CatalogDenied message="No tenés permiso para crear etiquetas." />
      )}
    </ClassificationFormLayout>
  );
}

export function TagEditPage({ tagId }: { tagId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = useStaffProfile();
  const canRead = profile.capabilities.includes("catalog:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const tagsQuery = useQuery({
    ...classificationTagsQueryOptions({ includeArchived: true }, queryClient),
    enabled: canRead,
  });
  const failure = tagsQuery.isError ? classificationQueryFailure(tagsQuery.error) : null;
  const isUnauthenticated = failure?.kind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const denied = !canRead || failure?.kind === "forbidden";
  const errored =
    failure !== null &&
    failure.kind !== "unauthenticated" &&
    failure.kind !== "forbidden" &&
    failure.kind !== "not-found";
  const loading = isUnauthenticated || (!denied && tagsQuery.isLoading);
  const tags = tagsQuery.data;
  const tag = tags?.find((item) => item.id === tagId) ?? null;
  const missing =
    !loading &&
    !denied &&
    !errored &&
    (failure?.kind === "not-found" || (tags !== undefined && tag === null));
  const ready = !loading && !denied && !errored && !missing && tag !== null;
  const title = "Editar etiqueta";
  const description =
    tag === null
      ? "Actualizá el nombre de la etiqueta seleccionada."
      : `Cambiá el nombre de «${tag.name}».`;
  const breadcrumb = classificationFormBreadcrumb("tags", title);

  return (
    <ClassificationFormLayout
      title={title}
      titleId="tag-form-title"
      description={description}
      breadcrumb={breadcrumb}
    >
      {loading ? <ClassificationFormLoading message="Cargando etiqueta…" /> : null}
      {!loading && denied ? (
        <CatalogDenied message="No tenés permiso para consultar las etiquetas." />
      ) : null}
      {!loading && !denied && !errored && missing ? (
        <ClassificationFormMissing message="No encontramos la etiqueta solicitada." />
      ) : null}
      {!loading && !denied && !missing && errored ? (
        <CatalogRetry
          message="No pudimos cargar la etiqueta. Intentá nuevamente."
          onRetry={() => {
            void tagsQuery.refetch();
          }}
        />
      ) : null}
      {ready ? <TagForm key={tag.id} tag={tag} canManage={canManage} /> : null}
    </ClassificationFormLayout>
  );
}
