import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CatalogFormAlert } from "@/components/catalog-states";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, FormSectionHeader } from "@/components/ui/field";
import { FormModal, FormModalActions, ModalTrigger } from "@/components/ui/modal";
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import {
  CATALOG_DUPLICATE_ATTRIBUTE_COPY,
  CreateCatalogProductAttributeBodySchema,
} from "@/lib/catalog-api";

export type DraftVariantAttribute = {
  id: string;
  name: string;
};

type AttributeEditor = { mode: "add" } | { mode: "edit"; id: string };

function normalizeAttributeName(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function DraftAttributeModal({
  mode,
  inputId,
  initialName,
  otherNames,
  onSave,
  onCancel,
}: {
  mode: "add" | "edit";
  inputId: string;
  initialName: string;
  otherNames: string[];
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const form = useCatalogFormStore<{ name: string; error: string | null }>(() => ({
    name: initialName,
    error: null,
  }));
  const name = useCatalogFormValue(form, (state) => state.name);
  const error = useCatalogFormValue(form, (state) => state.error);
  const isAdd = mode === "add";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = CreateCatalogProductAttributeBodySchema.safeParse({ name });
    if (!parsed.success) {
      form.getState().setField("error", "Ingresá un nombre para el atributo.");
      return;
    }
    if (otherNames.includes(normalizeAttributeName(parsed.data.name))) {
      form.getState().setField("error", CATALOG_DUPLICATE_ATTRIBUTE_COPY);
      return;
    }
    onSave(parsed.data.name);
  }

  return (
    <FormModal
      open
      title={isAdd ? "Agregar atributo" : "Renombrar atributo"}
      description={
        isAdd
          ? "Definí un atributo para las variantes de este producto."
          : `Cambiá el nombre de «${initialName}».`
      }
      onClose={onCancel}
    >
      <form
        aria-label={isAdd ? "Agregar atributo" : "Renombrar atributo"}
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit}
      >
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
            onChange={(event) => {
              form.getState().setFields({ name: event.target.value, error: null });
            }}
            className={FIELD_INPUT_CLASS}
          />
        </div>
        <FormModalActions
          submitLabel={isAdd ? "Agregar atributo" : "Guardar atributo"}
          onCancel={onCancel}
        />
      </form>
    </FormModal>
  );
}

export function DraftVariantAttributesEditor({
  attributes,
  disabled,
  onAdd,
  onRename,
  onRemove,
}: {
  attributes: DraftVariantAttribute[];
  disabled: boolean;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  const [editor, setEditor] = useState<AttributeEditor | null>(null);
  const editingAttribute =
    editor?.mode === "edit"
      ? (attributes.find((attribute) => attribute.id === editor.id) ?? null)
      : null;

  function closeEditor() {
    setEditor(null);
  }

  const otherNames = attributes
    .filter((attribute) =>
      editor?.mode === "edit" && attribute.id === editor.id ? false : true,
    )
    .map((attribute) => normalizeAttributeName(attribute.name));

  return (
    <section aria-label="Atributos de variante" className="space-y-4">
      <FormSectionHeader
        title="Atributos de variante"
        description="Definí qué atributos describen las variantes del producto."
        actions={
          <ModalTrigger
            label="Agregar atributo"
            icon={Plus}
            variant="outline"
            size="default"
            disabled={disabled}
            onClick={() => setEditor({ mode: "add" })}
          />
        }
      />
      {attributes.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Todavía no definiste atributos de variante; las variantes pueden quedar sin atributos.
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
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  aria-label={`Renombrar atributo ${attribute.name}`}
                  onClick={() => setEditor({ mode: "edit", id: attribute.id })}
                >
                  Renombrar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  aria-label={`Quitar atributo ${attribute.name}`}
                  onClick={() => onRemove(attribute.id)}
                >
                  Quitar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editor?.mode === "add" ? (
        <DraftAttributeModal
          key="draft-attribute-add"
          mode="add"
          inputId="draft-attribute-new-name"
          initialName=""
          otherNames={otherNames}
          onSave={(name) => {
            onAdd(name);
            closeEditor();
          }}
          onCancel={closeEditor}
        />
      ) : null}
      {editor?.mode === "edit" && editingAttribute !== null ? (
        <DraftAttributeModal
          key={`draft-attribute-edit-${editingAttribute.id}`}
          mode="edit"
          inputId={`draft-attribute-edit-${editingAttribute.id}-name`}
          initialName={editingAttribute.name}
          otherNames={otherNames}
          onSave={(name) => {
            onRename(editingAttribute.id, name);
            closeEditor();
          }}
          onCancel={closeEditor}
        />
      ) : null}
    </section>
  );
}
