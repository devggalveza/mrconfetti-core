import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { FormModal, FormModalActions } from "@/components/ui/modal";
import {
  CatalogTagBodySchema,
  classificationMutationFailure,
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

export function TagFormModal({
  tag,
  onClose,
}: {
  tag: CatalogTag | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const mutation = useClassificationMutation(saveTag);
  const [name, setName] = useState(tag?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const editing = tag !== null;
  const locked = mutation.isPending;
  const title = editing ? "Editar etiqueta" : "Nueva etiqueta";
  const nameId = editing ? `catalog-tag-${tag.id}-name` : "catalog-tag-new-name";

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
          ? "No tenés permiso para editar etiquetas."
          : "No tenés permiso para crear etiquetas.",
      );
      return;
    }
    if (failure.kind === "not-found") {
      setError("La etiqueta ya no existe. Cerrá y recargá el listado.");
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
    <FormModal
      open
      title={title}
      description={
        editing
          ? `Cambiá el nombre de «${tag.name}».`
          : "Creá una etiqueta para agrupar productos del catálogo."
      }
      submitting={locked}
      onClose={onClose}
    >
      <form aria-label={title} noValidate className="space-y-5" onSubmit={handleSubmit}>
        {error ? <CatalogFormAlert message={error} /> : null}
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
        <FormModalActions
          submitLabel={editing ? "Guardar cambios" : "Crear etiqueta"}
          pendingLabel={editing ? "Guardando…" : "Creando…"}
          submitting={locked}
          onCancel={onClose}
        />
      </form>
    </FormModal>
  );
}
