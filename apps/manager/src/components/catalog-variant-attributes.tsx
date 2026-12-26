import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert, CatalogUncertainResult } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, FormSectionHeader } from "@/components/ui/field";
import { ConfirmModal, FormModal, FormModalActions, ModalTrigger } from "@/components/ui/modal";
import {
  AddCatalogVariantAttributeBodySchema,
  CATALOG_ATTRIBUTE_NOT_FOUND_COPY,
  CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE,
  RenameCatalogVariantAttributeBodySchema,
  addCatalogVariantAttribute,
  catalogConflictCopy,
  deleteCatalogVariantAttribute,
  renameCatalogVariantAttribute,
  type CatalogVariantAttribute,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

function AddVariantAttributeForm({
  productId,
  disabled,
  onChanged,
  onNotFound,
}: {
  productId: string;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const inputId = `add-variant-attribute-${productId}-name`;

  function openForm() {
    setName("");
    setError(null);
    setUncertain(false);
    setAdding(true);
  }

  function closeForm() {
    setAdding(false);
    if (uncertain) {
      onChanged();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    setUncertain(false);
    const parsed = AddCatalogVariantAttributeBodySchema.safeParse({ name });
    if (!parsed.success) {
      setError("Ingresá un nombre para el atributo.");
      return;
    }
    if (!API_BASE) {
      setError("No pudimos guardar el atributo. Intentá nuevamente.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await addCatalogVariantAttribute(API_BASE, productId, parsed.data);
    setSubmitting(false);
    if (result.ok) {
      setAdding(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError("No tenés permiso para modificar el catálogo.");
      return;
    }
    if (result.failure.kind === "not-found") {
      if (result.failure.message === CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE) {
        setError(CATALOG_ATTRIBUTE_NOT_FOUND_COPY);
        return;
      }
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá el nombre del atributo.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setError(catalogConflictCopy(result.failure.message));
      return;
    }
    setUncertain(true);
  }

  return (
    <>
      <ModalTrigger
        label="Agregar atributo"
        icon={Plus}
        variant="default"
        size="default"
        disabled={disabled}
        onClick={openForm}
      />
      <FormModal
        open={adding}
        title="Agregar atributo"
        description="Definí un nombre para el nuevo atributo de variante."
        submitting={submitting}
        onClose={closeForm}
      >
        <form aria-label="Agregar atributo" noValidate className="space-y-5" onSubmit={handleSubmit}>
          {uncertain ? <CatalogUncertainResult /> : null}
          {error ? <CatalogFormAlert message={error} /> : null}
          <div className="space-y-2">
            <label htmlFor={inputId} className={FIELD_LABEL_CLASS}>
              Nombre del atributo
            </label>
            <input
              id={inputId}
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={locked}
              aria-invalid={error ? "true" : undefined}
              onChange={(event) => {
                setName(event.target.value);
                if (error !== null) {
                  setError(null);
                }
              }}
              className={FIELD_INPUT_CLASS}
            />
          </div>
          <FormModalActions
            submitLabel="Agregar atributo"
            pendingLabel="Agregando…"
            submitting={submitting}
            disabled={disabled}
            onCancel={closeForm}
          />
        </form>
      </FormModal>
    </>
  );
}

function RenameVariantAttributeForm({
  productId,
  attribute,
  disabled,
  onChanged,
  onNotFound,
}: {
  productId: string;
  attribute: CatalogVariantAttribute;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(attribute.name);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const locked = submitting || disabled;
  const inputId = `rename-variant-attribute-${productId}-${attribute.id}-name`;

  function openForm() {
    setName(attribute.name);
    setError(null);
    setUncertain(false);
    setEditing(true);
  }

  function closeForm() {
    setEditing(false);
    if (uncertain) {
      onChanged();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitting) {
      return;
    }
    setUncertain(false);
    const parsed = RenameCatalogVariantAttributeBodySchema.safeParse({ name });
    if (!parsed.success) {
      setError("Ingresá un nombre para el atributo.");
      return;
    }
    if (!API_BASE) {
      setError("No pudimos guardar el atributo. Intentá nuevamente.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const result = await renameCatalogVariantAttribute(
      API_BASE,
      productId,
      attribute.id,
      parsed.data,
    );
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
      setError("No tenés permiso para modificar el catálogo.");
      return;
    }
    if (result.failure.kind === "not-found") {
      if (result.failure.message === CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE) {
        setError(CATALOG_ATTRIBUTE_NOT_FOUND_COPY);
        return;
      }
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá el nombre del atributo.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setError(catalogConflictCopy(result.failure.message));
      return;
    }
    setUncertain(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={`Renombrar atributo ${attribute.name}`}
        onClick={openForm}
      >
        Renombrar
      </Button>
      <FormModal
        open={editing}
        title="Renombrar atributo"
        description={`Cambiá el nombre de «${attribute.name}».`}
        submitting={submitting}
        onClose={closeForm}
      >
        <form
          aria-label="Renombrar atributo"
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          {uncertain ? <CatalogUncertainResult /> : null}
          {error ? <CatalogFormAlert message={error} /> : null}
          <div className="space-y-2">
            <label htmlFor={inputId} className={FIELD_LABEL_CLASS}>
              Nombre del atributo
            </label>
            <input
              id={inputId}
              name="name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={locked}
              aria-invalid={error ? "true" : undefined}
              onChange={(event) => {
                setName(event.target.value);
                if (error !== null) {
                  setError(null);
                }
              }}
              className={FIELD_INPUT_CLASS}
            />
          </div>
          <FormModalActions
            submitLabel="Guardar atributo"
            pendingLabel="Guardando…"
            submitting={submitting}
            disabled={disabled}
            onCancel={closeForm}
          />
        </form>
      </FormModal>
    </>
  );
}

function DeleteVariantAttributeAction({
  productId,
  attribute,
  disabled,
  onChanged,
  onNotFound,
}: {
  productId: string;
  attribute: CatalogVariantAttribute;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const locked = submitting || disabled;
  const uncertainCopy =
    "No pudimos confirmar si el atributo se eliminó; revisá el producto antes de reintentar.";

  function openConfirm() {
    setError(null);
    setUncertain(false);
    setConfirming(true);
  }

  function closeConfirm() {
    const wasUncertain = uncertain;
    setConfirming(false);
    setError(null);
    setUncertain(false);
    if (wasUncertain) {
      onChanged();
    }
  }

  async function handleConfirm() {
    if (submitting || disabled) {
      return;
    }
    if (!API_BASE) {
      setUncertain(false);
      setError("No pudimos eliminar el atributo. Intentá nuevamente.");
      return;
    }
    setError(null);
    setUncertain(false);
    setSubmitting(true);
    const result = await deleteCatalogVariantAttribute(API_BASE, productId, attribute.id);
    setSubmitting(false);
    if (result.ok) {
      setConfirming(false);
      onChanged();
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setError("No tenés permiso para modificar el catálogo.");
      return;
    }
    if (result.failure.kind === "not-found") {
      if (result.failure.message === CATALOG_ATTRIBUTE_NOT_FOUND_MESSAGE) {
        setError(CATALOG_ATTRIBUTE_NOT_FOUND_COPY);
        return;
      }
      onNotFound();
      return;
    }
    if (result.failure.kind === "invalid") {
      setError("Revisá los datos del catálogo.");
      return;
    }
    if (result.failure.kind === "conflict") {
      setError(catalogConflictCopy(result.failure.message));
      return;
    }
    setUncertain(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={`Eliminar atributo ${attribute.name}`}
        onClick={openConfirm}
      >
        Eliminar
      </Button>
      <ConfirmModal
        open={confirming}
        title={`¿Eliminar el atributo «${attribute.name}»?`}
        description="Se quitará de este producto. Si alguna variante tiene un valor, no se podrá eliminar."
        submitting={submitting}
        onClose={closeConfirm}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="min-h-10"
              disabled={submitting}
              onClick={closeConfirm}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-10"
              disabled={locked}
              onClick={() => {
                void handleConfirm();
              }}
            >
              {submitting ? "Eliminando…" : uncertain ? "Reintentar" : "Confirmar eliminación"}
            </Button>
          </>
        }
      >
        {uncertain ? (
          <CatalogFormAlert message={uncertainCopy} />
        ) : error ? (
          <CatalogFormAlert message={error} />
        ) : null}
      </ConfirmModal>
    </>
  );
}

export function ProductVariantAttributesSection({
  productId,
  attributes,
  canManage,
  archived,
  disabled,
  onChanged,
  onNotFound,
}: {
  productId: string;
  attributes: CatalogVariantAttribute[];
  canManage: boolean;
  archived: boolean;
  disabled: boolean;
  onChanged: () => void;
  onNotFound: () => void;
}) {
  const editable = canManage && !archived;

  return (
    <section aria-label="Atributos de variante" className="space-y-4 border-t pt-8">
      <FormSectionHeader
        title="Atributos de variante"
        description="Se completan en cada variante en este orden."
        actions={
          editable ? (
            <AddVariantAttributeForm
              productId={productId}
              disabled={disabled}
              onChanged={onChanged}
              onNotFound={onNotFound}
            />
          ) : undefined
        }
      />
      {attributes.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Este producto todavía no tiene atributos de variante.
        </p>
      ) : (
        <ul
          aria-label="Atributos de variante definidos"
          className="divide-y rounded-xl border bg-card text-card-foreground"
        >
          {attributes.map((attribute) => (
            <li
              key={attribute.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <p className="min-w-0 text-sm font-medium break-words">{attribute.name}</p>
              {editable ? (
                <div className="flex items-center gap-1">
                  <RenameVariantAttributeForm
                    productId={productId}
                    attribute={attribute}
                    disabled={disabled}
                    onChanged={onChanged}
                    onNotFound={onNotFound}
                  />
                  <DeleteVariantAttributeAction
                    productId={productId}
                    attribute={attribute}
                    disabled={disabled}
                    onChanged={onChanged}
                    onNotFound={onNotFound}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
