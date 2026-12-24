import { useNavigate } from "@tanstack/react-router";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  DraftVariantEditor,
  EMPTY_DRAFT_VARIANT,
  compactDraftVariant,
  draftVariantValues,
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
import { Stepper } from "@/components/ui/stepper";
import {
  AddCatalogVariantBodySchema,
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CreateCatalogProductBodySchema,
  createCatalogProduct,
  type AddCatalogVariantBody,
  type CreateCatalogProductBody,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type Step = 1 | 2 | 3;

type FormErrors = {
  name?: string;
  form?: string;
};

type DraftVariant = {
  id: string;
  body: AddCatalogVariantBody;
};

type DraftEditorState = { mode: "add" } | { mode: "edit"; id: string };

const STEP_CONTENT = {
  1: {
    title: "Datos del producto",
    description: "Información principal del producto",
  },
  2: {
    title: "Variantes",
    description: "Agregá las variantes que tendrá el producto.",
  },
  3: {
    title: "Vista previa",
    description: "Revisá el producto antes de guardarlo.",
  },
} as const;

function variantAttributes(body: AddCatalogVariantBody): string {
  const attributes = [
    body.color ? `Color: ${body.color}` : null,
    body.design ? `Diseño: ${body.design}` : null,
    body.material ? `Material: ${body.material}` : null,
  ].filter((item): item is string => item !== null);
  return attributes.length > 0 ? attributes.join(" · ") : "Sin color, diseño ni material";
}

function variantSize(body: AddCatalogVariantBody): string {
  return body.size ?? "Sin talla";
}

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
  const [variants, setVariants] = useState<DraftVariant[]>([]);
  const [editor, setEditor] = useState<DraftEditorState | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const nextDraftIdRef = useRef(0);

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
          description=""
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

  function openNewVariantEditor() {
    setErrors({});
    setEditor({ mode: "add" });
  }

  function openEditVariantEditor(id: string) {
    setErrors({});
    setEditor({ mode: "edit", id });
  }

  function handleAddVariant(body: AddCatalogVariantBody) {
    nextDraftIdRef.current += 1;
    setVariants((current) => [
      ...current,
      { id: `draft-variant-${nextDraftIdRef.current}`, body },
    ]);
    setEditor(null);
  }

  function handleUpdateVariant(id: string, body: AddCatalogVariantBody) {
    setVariants((current) =>
      current.map((variant) => (variant.id === id ? { ...variant, body } : variant)),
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
    const variantBodies: AddCatalogVariantBody[] = [];
    for (const variant of variants) {
      const parsedVariant = AddCatalogVariantBodySchema.safeParse(
        compactDraftVariant(variant.body),
      );
      if (!parsedVariant.success) {
        setStep(2);
        setErrors({ form: "Revisá los datos de la variante." });
        return;
      }
      variantBodies.push(compactDraftVariant(parsedVariant.data));
    }
    if (!API_BASE) {
      setErrors({ form: "No pudimos crear el producto. Intentá nuevamente." });
      return;
    }
    const body: CreateCatalogProductBody =
      variantBodies.length > 0
        ? { name: parsedName.data.name, variants: variantBodies }
        : { name: parsedName.data.name };
    submittingRef.current = true;
    setSubmitting(true);
    const result = await createCatalogProduct(API_BASE, body);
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
            : CATALOG_NEUTRAL_CONFLICT_MESSAGE,
      });
      return;
    }
    setUncertain(true);
  }

  const stepMeta = STEP_CONTENT[step];
  const editingVariant =
    editor?.mode === "edit"
      ? (variants.find((variant) => variant.id === editor.id) ?? null)
      : null;
  const editorInitialValues: DraftVariantValues =
    editingVariant !== null ? draftVariantValues(editingVariant.body) : EMPTY_DRAFT_VARIANT;

  return (
    <section aria-labelledby="new-product-title" className="w-full max-w-4xl space-y-6">
      <PageHeader
        title="Nuevo producto"
        titleId="new-product-title"
        description=""
        breadcrumb={breadcrumb}
      />
      <div className="overflow-hidden rounded-2xl border bg-card text-card-foreground">
        <Stepper
          inset
          step={step}
          totalSteps={3}
          title={stepMeta.title}
          description={stepMeta.description}
          className="p-4 sm:p-6"
        />
        <div className="border-t border-border p-4 sm:p-6">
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
                  <label htmlFor="product-name" className="text-sm font-medium">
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
                    className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
                  />
                  {errors.name ? (
                    <p id="product-name-error" role="alert" className="text-sm text-destructive">
                      {errors.name}
                    </p>
                  ) : null}
                </div>
              </form>
              <div className="mt-8 flex flex-wrap justify-end gap-2">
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
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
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
                    initialValues={EMPTY_DRAFT_VARIANT}
                    onSave={handleAddVariant}
                    onCancel={() => setEditor(null)}
                  />
                ) : null}
                {editingVariant !== null ? (
                  <DraftVariantEditor
                    key={`draft-variant-edit-${editingVariant.id}`}
                    mode="edit"
                    initialValues={editorInitialValues}
                    onSave={(body) => handleUpdateVariant(editingVariant.id, body)}
                    onCancel={() => setEditor(null)}
                  />
                ) : null}
                <DataTable
                  label="Variantes del producto"
                  className="min-w-xl"
                  columns={[
                    { label: "Variante" },
                    { label: "Talla" },
                    { label: "Acciones", align: "end" },
                  ]}
                >
                  {variants.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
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
                          {variantAttributes(variant.body)}
                        </th>
                        <DataTableCell className="align-middle">
                          {variantSize(variant.body)}
                        </DataTableCell>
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
              <div className="mt-8 flex flex-wrap justify-end gap-2">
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
              </div>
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
                <div className="space-y-3">
                  <h2 className="font-semibold">Variantes</h2>
                  <DataTable
                    label="Vista previa del producto"
                    className="min-w-xl"
                    columns={[{ label: "Variante" }, { label: "Talla" }]}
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
                            {variantAttributes(variant.body)}
                          </th>
                          <DataTableCell className="align-middle">
                            {variantSize(variant.body)}
                          </DataTableCell>
                        </tr>
                      ))
                    )}
                  </DataTable>
                </div>
              </div>
              <div className="mt-8 flex flex-wrap justify-end gap-2">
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
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
