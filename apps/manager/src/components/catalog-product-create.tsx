import { useNavigate } from "@tanstack/react-router";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  DraftVariantAttributesEditor,
  type DraftVariantAttribute,
} from "@/components/catalog-draft-attributes";
import {
  DraftVariantEditor,
  draftVariantBody,
  draftVariantSummary,
  type DraftVariantValues,
} from "@/components/catalog-draft-variant-editor";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogUncertainResult,
} from "@/components/catalog-states";
import { DataTableCell, DataTable } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, FormActionBar } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import {
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CreateCatalogProductBodySchema,
  CreateCatalogProductVariantBodySchema,
  catalogAttributeConflictCopy,
  createCatalogProduct,
  type CreateCatalogProductBody,
  type CreateCatalogProductVariantBody,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type Step = 1 | 2 | 3;

type FormErrors = {
  name?: string;
  form?: string;
};

type DraftVariant = {
  id: string;
  values: DraftVariantValues;
};

type DraftEditorState = { mode: "add" } | { mode: "edit"; id: string };

const STEP_CONTENT = {
  1: {
    title: "Datos del producto",
    description: "Información principal del producto",
  },
  2: {
    title: "Variantes",
    description: "Definí los atributos y las variantes que tendrá el producto.",
  },
  3: {
    title: "Vista previa",
    description: "Revisá el producto antes de guardarlo.",
  },
} as const;

function preventInputEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}

export function CatalogProductCreate() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState("");
  const [attributes, setAttributes] = useState<DraftVariantAttribute[]>([]);
  const [variants, setVariants] = useState<DraftVariant[]>([]);
  const [editor, setEditor] = useState<DraftEditorState | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const nextDraftIdRef = useRef(0);
  const nextAttributeIdRef = useRef(0);

  const breadcrumb = [
    { label: "Inicio", to: "/" as const },
    { label: "Catálogo", to: "/catalogo" as const },
    { label: "Nuevo producto" },
  ];

  if (!canManage) {
    return (
      <section aria-labelledby="new-product-title" className="space-y-4">
        <PageHeader
          title="Nuevo producto"
          titleId="new-product-title"
          description="Cargá los datos y las variantes para sumarlo al catálogo."
          breadcrumb={breadcrumb}
        />
        <CatalogDenied message="No tenés permiso para crear productos." />
      </section>
    );
  }

  function goToStep(next: Step) {
    setErrors({});
    setEditor(null);
    setStep(next);
  }

  function handleContinueFromName() {
    const parsed = CreateCatalogProductBodySchema.safeParse({ name });
    if (!parsed.success) {
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    setName(parsed.data.name);
    setErrors({});
    setStep(2);
  }

  function handleAddAttribute(attributeName: string) {
    nextAttributeIdRef.current += 1;
    setAttributes((current) => [
      ...current,
      { id: `draft-attribute-${nextAttributeIdRef.current}`, name: attributeName },
    ]);
  }

  function handleRenameAttribute(id: string, attributeName: string) {
    setAttributes((current) =>
      current.map((attribute) =>
        attribute.id === id ? { ...attribute, name: attributeName } : attribute,
      ),
    );
  }

  function handleRemoveAttribute(id: string) {
    setAttributes((current) => current.filter((attribute) => attribute.id !== id));
    setVariants((current) =>
      current.map((variant) => ({
        ...variant,
        values: Object.fromEntries(
          Object.entries(variant.values).filter(([attributeId]) => attributeId !== id),
        ),
      })),
    );
  }

  function openNewVariantEditor() {
    setErrors({});
    setEditor({ mode: "add" });
  }

  function openEditVariantEditor(id: string) {
    setErrors({});
    setEditor({ mode: "edit", id });
  }

  function handleAddVariant(values: DraftVariantValues) {
    nextDraftIdRef.current += 1;
    setVariants((current) => [
      ...current,
      { id: `draft-variant-${nextDraftIdRef.current}`, values },
    ]);
    setEditor(null);
  }

  function handleUpdateVariant(id: string, values: DraftVariantValues) {
    setVariants((current) =>
      current.map((variant) => (variant.id === id ? { ...variant, values } : variant)),
    );
    setEditor(null);
  }

  function handleRemoveVariant(id: string) {
    setVariants((current) => current.filter((variant) => variant.id !== id));
    setEditor((current) => (current?.mode === "edit" && current.id === id ? null : current));
  }

  async function handleSave() {
    if (submittingRef.current) {
      return;
    }
    setUncertain(false);
    setErrors({});
    const parsedName = CreateCatalogProductBodySchema.safeParse({ name });
    if (!parsedName.success) {
      setStep(1);
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    const variantBodies: CreateCatalogProductVariantBody[] = [];
    for (const variant of variants) {
      const parsedVariant = CreateCatalogProductVariantBodySchema.safeParse(
        draftVariantBody(attributes, variant.values),
      );
      if (!parsedVariant.success) {
        setStep(2);
        setErrors({ form: "Revisá los datos de la variante." });
        return;
      }
      variantBodies.push(parsedVariant.data);
    }
    const bodyCandidate: CreateCatalogProductBody = {
      name: parsedName.data.name,
      ...(attributes.length > 0
        ? { variantAttributes: attributes.map((attribute) => ({ name: attribute.name })) }
        : {}),
      ...(variantBodies.length > 0 ? { variants: variantBodies } : {}),
    };
    const parsedBody = CreateCatalogProductBodySchema.safeParse(bodyCandidate);
    if (!parsedBody.success) {
      setStep(2);
      setErrors({ form: "Revisá los datos de la variante." });
      return;
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos crear el producto. Intentá nuevamente." });
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    const result = await createCatalogProduct(API_BASE, parsedBody.data);
    if (result.ok) {
      void navigate({ to: "/catalogo/$productId", params: { productId: result.data.id } });
      return;
    }
    submittingRef.current = false;
    setSubmitting(false);
    if (result.failure.kind === "invalid") {
      setErrors({ form: "Revisá el nombre del producto." });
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
      setErrors({
        form:
          result.failure.message === CATALOG_DUPLICATE_VARIANT_MESSAGE
            ? "Ya existe una variante con esa combinación para este producto."
            : (catalogAttributeConflictCopy(result.failure.message) ??
              CATALOG_NEUTRAL_CONFLICT_MESSAGE),
      });
      return;
    }
    setUncertain(true);
  }

  const stepMeta = STEP_CONTENT[step];
  const editingVariant =
    editor?.mode === "edit" ? (variants.find((variant) => variant.id === editor.id) ?? null) : null;
  const editorInitialValues: DraftVariantValues = editingVariant?.values ?? {};

  const saveMessage = uncertain
    ? "Guardado sin confirmar"
    : submitting
      ? "Guardando el producto"
      : "El producto todavía no se guardó";

  return (
    <section aria-labelledby="new-product-title" className="mx-auto max-w-2xl space-y-8 sm:py-4">
      <PageHeader
        title="Nuevo producto"
        titleId="new-product-title"
        description="Cargá los datos y las variantes para sumarlo al catálogo."
        breadcrumb={breadcrumb}
      />
      <div data-slot="product-form" className="space-y-8">
        <Stepper
          inset
          step={step}
          totalSteps={3}
          title={stepMeta.title}
          description={stepMeta.description}
        />
        <div className="space-y-8">
          {step === 1 ? (
            <>
              <form
                aria-label="Datos del producto"
                noValidate
                className="space-y-4"
                onKeyDown={preventInputEnter}
                onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}
              >
                <div className="space-y-2">
                  <label htmlFor="product-name" className={FIELD_LABEL_CLASS}>
                    Nombre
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
                    onChange={(event) => {
                      setName(event.target.value);
                      if (errors.name) {
                        setErrors({});
                      }
                    }}
                    placeholder="Ej.: Globo metálico"
                    className={FIELD_INPUT_CLASS}
                  />
                  {errors.name ? (
                    <p id="product-name-error" role="alert" className="text-sm text-destructive">
                      {errors.name}
                    </p>
                  ) : null}
                </div>
              </form>
              <FormActionBar message={saveMessage}>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={() => void navigate({ to: "/catalogo" })}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={handleContinueFromName}
                >
                  Siguiente
                </Button>
              </FormActionBar>
            </>
          ) : null}

          {step === 2 ? (
            <>
              {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
              <DraftVariantAttributesEditor
                attributes={attributes}
                disabled={submitting}
                onAdd={handleAddAttribute}
                onRename={handleRenameAttribute}
                onRemove={handleRemoveAttribute}
              />
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-semibold">Variantes</h2>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-10"
                    onClick={openNewVariantEditor}
                  >
                    Nuevo
                  </Button>
                </div>
                {editor?.mode === "add" ? (
                  <DraftVariantEditor
                    key="draft-variant-add"
                    mode="add"
                    attributes={attributes}
                    initialValues={{}}
                    onSave={handleAddVariant}
                    onCancel={() => setEditor(null)}
                  />
                ) : null}
                {editingVariant !== null ? (
                  <DraftVariantEditor
                    key={`draft-variant-edit-${editingVariant.id}`}
                    mode="edit"
                    attributes={attributes}
                    initialValues={editorInitialValues}
                    onSave={(values) => handleUpdateVariant(editingVariant.id, values)}
                    onCancel={() => setEditor(null)}
                  />
                ) : null}
                <DataTable
                  variant="framed"
                  label="Variantes del producto"
                  className="min-w-xl"
                  columns={[{ label: "Variante" }, { label: "Acciones", align: "end" }]}
                >
                  {variants.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        className="px-3 py-6 text-left text-sm text-muted-foreground sm:text-center"
                      >
                        Sin variantes
                      </td>
                    </tr>
                  ) : (
                    variants.map((variant) => (
                      <tr key={variant.id}>
                        <th
                          scope="row"
                          className="px-3 py-3.5 text-left align-middle font-medium text-foreground"
                        >
                          {draftVariantSummary(attributes, variant.values)}
                        </th>
                        <DataTableCell align="end" className="align-middle">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditVariantEditor(variant.id)}
                            >
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveVariant(variant.id)}
                            >
                              Quitar
                            </Button>
                          </div>
                        </DataTableCell>
                      </tr>
                    ))
                  )}
                </DataTable>
              </div>
              <FormActionBar message={saveMessage}>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={() => goToStep(1)}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={submitting || editor !== null}
                  onClick={() => goToStep(3)}
                >
                  Siguiente
                </Button>
              </FormActionBar>
            </>
          ) : null}

          {step === 3 ? (
            <>
              {uncertain ? <CatalogUncertainResult /> : null}
              {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
              <div className="space-y-6">
                <div className="space-y-2">
                  <h2 className="text-sm font-medium text-muted-foreground">Nombre</h2>
                  <p className="font-medium break-words [overflow-wrap:anywhere]">{name}</p>
                </div>
                {attributes.length > 0 ? (
                  <div className="space-y-2">
                    <h2 className="text-sm font-medium text-muted-foreground">
                      Atributos de variante
                    </h2>
                    <ul className="flex flex-wrap gap-2">
                      {attributes.map((attribute) => (
                        <li
                          key={attribute.id}
                          className="rounded-full border px-2.5 py-1 text-sm font-medium break-words"
                        >
                          {attribute.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="space-y-3">
                  <h2 className="font-semibold">Variantes</h2>
                  <DataTable
                    variant="framed"
                    label="Vista previa del producto"
                    className="min-w-xl"
                    columns={[{ label: "Variante" }]}
                  >
                    {variants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={1}
                          className="px-3 py-6 text-left text-sm text-muted-foreground sm:text-center"
                        >
                          Sin variantes
                        </td>
                      </tr>
                    ) : (
                      variants.map((variant) => (
                        <tr key={variant.id}>
                          <th
                            scope="row"
                            className="px-3 py-3.5 text-left align-middle font-medium text-foreground"
                          >
                            {draftVariantSummary(attributes, variant.values)}
                          </th>
                        </tr>
                      ))
                    )}
                  </DataTable>
                </div>
              </div>
              <FormActionBar message={saveMessage}>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={() => goToStep(2)}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={submitting}
                  onClick={() => void handleSave()}
                >
                  {submitting ? "Guardando…" : "Guardar"}
                </Button>
              </FormActionBar>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
