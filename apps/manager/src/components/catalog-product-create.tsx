import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CatalogCreateActions } from "@/components/catalog-create-step-actions";
import type { DraftVariantAttribute } from "@/components/catalog-draft-attributes";
import {
  CatalogDraftOptionsEditor,
  CatalogDraftVariantsTable,
} from "@/components/catalog-draft-options";
import {
  CatalogDraftPresentations,
  type CatalogDraftPresentationTarget,
} from "@/components/catalog-draft-presentations";
import {
  DraftVariantEditor,
  draftVariantBody,
  draftVariantSummary,
  type DraftVariantValues,
} from "@/components/catalog-draft-variant-editor";
import {
  CatalogProductImages,
  CatalogProductImagesPreview,
} from "@/components/catalog-product-images";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogUncertainResult,
} from "@/components/catalog-states";
import { DataTableCell, DataTable } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, FormSectionHeader } from "@/components/ui/field";
import { ConfirmModal } from "@/components/ui/modal";
import { Stepper } from "@/components/ui/stepper";
import {
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CreateCatalogProductBodySchema,
  CreateCatalogProductVariantBodySchema,
  catalogAttributeConflictCopy,
  createCatalogProduct,
} from "@/lib/catalog-api";
import { releaseCatalogDraftImages, type CatalogDraftImage } from "@/lib/catalog-draft-images";
import {
  catalogDraftCreateProductBody,
  createCatalogDraftOptions,
  excludeCatalogDraftVariant,
  generateCatalogDraftVariants,
  type CatalogDraftGeneratedVariant,
  type CatalogDraftOptionsModel,
} from "@/lib/catalog-draft-options";
import {
  catalogDraftPresentationLabel,
  reconcileCatalogDraftPresentations,
  type CatalogDraftPresentation,
} from "@/lib/catalog-draft-presentations";
import { API_BASE } from "@/lib/server-api";

type Step = 1 | 2 | 3 | 4 | 5;

type FormErrors = {
  name?: string;
  form?: string;
};

type DraftVariant = {
  id: string;
  values: DraftVariantValues;
};

type DraftEditorState = { mode: "add" } | { mode: "edit"; id: string };

const STEPPER_PAGE_CONTAINER_STYLE =
  '[data-slot="page-container"]:has(> [data-slot="stepper"]) { max-width: none; }';

const STEPS = [
  {
    title: "Datos del producto",
    heading: "Datos del producto",
    description: "Ingresá el nombre con el que se identificará en el catálogo.",
  },
  {
    title: "Variantes",
    heading: "Variantes del producto",
    description:
      "Agregá las opciones que correspondan a este producto o continuá sin variantes.",
  },
  {
    title: "Imágenes",
    heading: "Imágenes del producto",
    description: "Agregá una o varias imágenes. La primera será la portada del producto.",
  },
  {
    title: "Presentaciones",
    heading: "Presentaciones",
    description: "",
  },
  {
    title: "Revisión",
    heading: "Revisar producto",
    description: "Revisá el producto antes de guardarlo.",
  },
] as const;

function preventInputEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}

function variantKeysFor(
  model: CatalogDraftOptionsModel,
  manualVariants: readonly DraftVariant[],
): string[] {
  const generation = generateCatalogDraftVariants(model);
  const keys = generation.ok ? generation.variants.map((variant) => variant.combinationKey) : [];
  return [...keys, ...manualVariants.map((variant) => `manual:${variant.id}`)];
}

export function CatalogProductCreate() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState("");
  const [optionsModel, setOptionsModel] = useState<CatalogDraftOptionsModel>(() =>
    createCatalogDraftOptions(),
  );
  const [variants, setVariants] = useState<DraftVariant[]>([]);
  const [images, setImages] = useState<CatalogDraftImage[]>([]);
  const [presentations, setPresentations] = useState<CatalogDraftPresentation[]>([]);
  const [editor, setEditor] = useState<DraftEditorState | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [uncertain, setUncertain] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingExtras, setConfirmingExtras] = useState(false);
  const submittingRef = useRef(false);
  const nextDraftIdRef = useRef(0);
  const nextPresentationSequenceRef = useRef(0);
  const imagesRef = useRef<CatalogDraftImage[]>(images);
  imagesRef.current = images;

  useEffect(
    () => () => {
      releaseCatalogDraftImages(imagesRef.current);
    },
    [],
  );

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

  const generation = generateCatalogDraftVariants(optionsModel);
  const generatedVariants: CatalogDraftGeneratedVariant[] = generation.ok ? generation.variants : [];
  const generationError = generation.ok
    ? null
    : `No se pueden generar más de ${generation.error.limit} variantes. Reducí la cantidad de valores.`;
  const optionAttributes: DraftVariantAttribute[] = optionsModel.options.map((option) => ({
    id: option.id,
    name: option.name,
  }));

  function goToStep(next: Step) {
    setErrors({});
    setEditor(null);
    setStep(next);
  }

  function handleCancel() {
    void navigate({ to: "/catalogo" });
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

  function handleOptionsChange(next: CatalogDraftOptionsModel) {
    const optionIds = new Set(next.options.map((option) => option.id));
    const nextVariants = variants.map((variant) => {
      const entries = Object.entries(variant.values).filter(([optionId]) =>
        optionIds.has(optionId),
      );
      if (entries.length === Object.keys(variant.values).length) {
        return variant;
      }
      return { ...variant, values: Object.fromEntries(entries) };
    });
    setOptionsModel(next);
    setVariants(nextVariants);
    setPresentations((current) =>
      reconcileCatalogDraftPresentations(current, variantKeysFor(next, nextVariants)),
    );
  }

  function handleExcludeVariant(variant: CatalogDraftGeneratedVariant) {
    const result = excludeCatalogDraftVariant(optionsModel, variant);
    if (!result.ok) {
      setErrors({ form: "Revisá las opciones del producto." });
      return;
    }
    handleOptionsChange(result.model);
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
    const nextVariants = [
      ...variants,
      { id: `draft-variant-${nextDraftIdRef.current}`, values },
    ];
    setVariants(nextVariants);
    setEditor(null);
    setPresentations((current) =>
      reconcileCatalogDraftPresentations(current, variantKeysFor(optionsModel, nextVariants)),
    );
  }

  function handleUpdateVariant(id: string, values: DraftVariantValues) {
    const nextVariants = variants.map((variant) =>
      variant.id === id ? { ...variant, values } : variant,
    );
    setVariants(nextVariants);
    setEditor(null);
    setPresentations((current) =>
      reconcileCatalogDraftPresentations(current, variantKeysFor(optionsModel, nextVariants)),
    );
  }

  function handleRemoveVariant(id: string) {
    const nextVariants = variants.filter((variant) => variant.id !== id);
    setVariants(nextVariants);
    setEditor((current) => (current?.mode === "edit" && current.id === id ? null : current));
    setPresentations((current) =>
      reconcileCatalogDraftPresentations(current, variantKeysFor(optionsModel, nextVariants)),
    );
  }

  function handleAddPresentation(input: Omit<CatalogDraftPresentation, "id">) {
    nextPresentationSequenceRef.current += 1;
    setPresentations((current) => [
      ...current,
      { id: `draft-presentation-${nextPresentationSequenceRef.current}`, ...input },
    ]);
  }

  function handleRemovePresentation(id: string) {
    setPresentations((current) => current.filter((presentation) => presentation.id !== id));
  }

  function handleSaveRequest() {
    if (submittingRef.current) {
      return;
    }
    if (images.length > 0 || presentations.length > 0) {
      setErrors({});
      setConfirmingExtras(true);
      return;
    }
    void handleSave();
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
    const extraVariants = variants.map((variant) =>
      draftVariantBody(optionAttributes, variant.values),
    );
    for (const extraVariant of extraVariants) {
      if (!CreateCatalogProductVariantBodySchema.safeParse(extraVariant).success) {
        setStep(2);
        setErrors({ form: "Revisá los datos de la variante." });
        return;
      }
    }
    const bodyResult = catalogDraftCreateProductBody({
      name: parsedName.data.name,
      model: optionsModel,
      extraVariants,
    });
    if (!bodyResult.ok) {
      setStep(2);
      setErrors({
        form: `No se pueden generar más de ${bodyResult.error.limit} variantes. Reducí la cantidad de valores.`,
      });
      return;
    }
    const parsedBody = CreateCatalogProductBodySchema.safeParse(bodyResult.body);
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

  const stepMeta = STEPS[step - 1]!;
  const stepDescription =
    step === 4
      ? `Agregá las formas de venta de ${name} ahora o más tarde desde el catálogo.`
      : stepMeta.description;
  const stepDescriptionId = `stepper-${step}-description`;
  const editingVariant =
    editor?.mode === "edit" ? (variants.find((variant) => variant.id === editor.id) ?? null) : null;
  const editorInitialValues: DraftVariantValues = editingVariant?.values ?? {};

  const presentationTargets: CatalogDraftPresentationTarget[] = [
    ...generatedVariants.map((variant) => ({
      key: variant.combinationKey,
      label: variant.selections.map((selection) => selection.value).join(" · "),
    })),
    ...variants.map((variant) => ({
      key: `manual:${variant.id}`,
      label: draftVariantSummary(optionAttributes, variant.values),
    })),
  ];
  if (presentationTargets.length === 0) {
    presentationTargets.push({ key: null, label: "Producto" });
  }
  const reviewVariants = [
    ...generatedVariants.map((variant) => ({
      key: variant.combinationKey,
      values: Object.fromEntries(variant.selections.map((selection) => [selection.optionId, selection.value])),
    })),
    ...variants.map((variant) => ({
      key: `manual:${variant.id}`,
      values: variant.values,
    })),
  ];
  const reviewColumns =
    optionsModel.options.length > 0
      ? optionsModel.options.map((option) => ({ label: option.name }))
      : [{ label: "Variante" }];
  const targetLabels = new Map(presentationTargets.map((target) => [target.key, target.label]));
  const extraKind =
    images.length > 0 && presentations.length > 0
      ? "imágenes ni presentaciones"
      : images.length > 0
        ? "imágenes"
        : "presentaciones";

  const saveMessage = uncertain
    ? "Guardado sin confirmar"
    : submitting
      ? "Guardando el producto"
      : "El producto todavía no se guardó";

  return (
    <>
      <style>{STEPPER_PAGE_CONTAINER_STYLE}</style>
      <Stepper
        step={step}
        steps={STEPS}
        descriptionId={stepDescriptionId}
        className="-mx-4 -mt-6 w-auto! sm:-mx-6"
      />
      <section
        aria-labelledby="new-product-title"
        className="mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8"
      >
        <PageHeader
          title="Nuevo producto"
          titleId="new-product-title"
          description="Cargá los datos y las variantes para sumarlo al catálogo."
          breadcrumb={breadcrumb}
        />
        <div data-slot="product-form" className="space-y-8">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{stepMeta.heading}</h2>
            <p id={stepDescriptionId} className="text-sm text-muted-foreground">
              {stepDescription}
            </p>
          </div>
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
                      Nombre del producto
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
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  onCancel={handleCancel}
                  onContinue={handleContinueFromName}
                />
              </>
            ) : null}

            {step === 2 ? (
              <>
                {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
                {generationError ? <CatalogFormAlert message={generationError} /> : null}
                <CatalogDraftOptionsEditor
                  model={optionsModel}
                  disabled={submitting}
                  onChange={handleOptionsChange}
                />
                <CatalogDraftVariantsTable
                  model={optionsModel}
                  variants={generatedVariants}
                  disabled={submitting}
                  onExclude={handleExcludeVariant}
                />
                <section data-slot="draft-extra-variants" className="space-y-4">
                  <FormSectionHeader
                    title="Variantes adicionales"
                    description="Agregá variantes que no salen de las combinaciones o editá las tuyas."
                    actions={
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-10"
                        disabled={submitting}
                        onClick={openNewVariantEditor}
                      >
                        Nueva variante
                      </Button>
                    }
                  />
                  {editor?.mode === "add" ? (
                    <DraftVariantEditor
                      key="draft-variant-add"
                      mode="add"
                      attributes={optionAttributes}
                      initialValues={{}}
                      onSave={handleAddVariant}
                      onCancel={() => setEditor(null)}
                    />
                  ) : null}
                  {editingVariant !== null ? (
                    <DraftVariantEditor
                      key={`draft-variant-edit-${editingVariant.id}`}
                      mode="edit"
                      attributes={optionAttributes}
                      initialValues={editorInitialValues}
                      onSave={(values) => handleUpdateVariant(editingVariant.id, values)}
                      onCancel={() => setEditor(null)}
                    />
                  ) : null}
                  <DataTable
                    variant="framed"
                    label="Variantes adicionales"
                    className="min-w-xl"
                    columns={[{ label: "Variante" }, { label: "Acciones", align: "end" }]}
                  >
                    {variants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2}
                          className="px-3 py-6 text-left text-sm text-muted-foreground sm:text-center"
                        >
                          Sin variantes adicionales
                        </td>
                      </tr>
                    ) : (
                      variants.map((variant) => (
                        <tr key={variant.id}>
                          <th
                            scope="row"
                            className="px-3 py-3.5 text-left align-middle font-medium text-foreground"
                          >
                            {draftVariantSummary(optionAttributes, variant.values)}
                          </th>
                          <DataTableCell align="end" className="align-middle">
                            <div className="inline-flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={submitting}
                                onClick={() => openEditVariantEditor(variant.id)}
                              >
                                Editar
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={submitting}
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
                </section>
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  continueDisabled={editor !== null || !generation.ok}
                  onCancel={handleCancel}
                  onPrevious={() => goToStep(1)}
                  onContinue={() => goToStep(3)}
                />
              </>
            ) : null}

            {step === 3 ? (
              <>
                <CatalogProductImages
                  images={images}
                  disabled={submitting}
                  onChange={setImages}
                />
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  onCancel={handleCancel}
                  onPrevious={() => goToStep(2)}
                  onContinue={() => goToStep(4)}
                />
              </>
            ) : null}

            {step === 4 ? (
              <>
                <CatalogDraftPresentations
                  targets={presentationTargets}
                  presentations={presentations}
                  disabled={submitting}
                  onAdd={handleAddPresentation}
                  onRemove={handleRemovePresentation}
                />
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  onCancel={handleCancel}
                  onPrevious={() => goToStep(3)}
                  onContinue={() => goToStep(5)}
                />
              </>
            ) : null}

            {step === 5 ? (
              <>
                {uncertain ? <CatalogUncertainResult /> : null}
                {errors.form ? <CatalogFormAlert message={errors.form} /> : null}
                <div className="space-y-6">
                  <section className="space-y-3 border-b pb-6">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold">Datos del producto</h3>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        disabled={submitting}
                        onClick={() => goToStep(1)}
                      >
                        Editar
                      </Button>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Nombre del producto</p>
                      <p className="text-sm font-medium break-words">{name}</p>
                    </div>
                  </section>

                  <section className="space-y-3 border-b pb-6">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold">Variantes del producto</h3>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        disabled={submitting}
                        onClick={() => goToStep(2)}
                      >
                        Editar
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Variantes generadas ({reviewVariants.length})
                    </p>
                    <DataTable
                      variant="framed"
                      label="Variantes del producto"
                      className="min-w-xl"
                      columns={reviewColumns}
                    >
                      {reviewVariants.length === 0 ? (
                        <tr>
                          <td
                            colSpan={reviewColumns.length}
                            className="px-3 py-6 text-left text-sm text-muted-foreground sm:text-center"
                          >
                            Sin variantes
                          </td>
                        </tr>
                      ) : (
                        reviewVariants.map((variant) => (
                          <tr key={variant.key}>
                            {optionsModel.options.length > 0 ? (
                              optionsModel.options.map((option) => (
                                <td
                                  key={option.id}
                                  className="px-3 py-3.5 text-foreground"
                                >
                                  {variant.values[option.id] ?? ""}
                                </td>
                              ))
                            ) : (
                              <td className="px-3 py-3.5 text-foreground">
                                {draftVariantSummary(optionAttributes, variant.values)}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </DataTable>
                  </section>

                  <section className="space-y-3 border-b pb-6">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold">Imágenes del producto</h3>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        disabled={submitting}
                        onClick={() => goToStep(3)}
                      >
                        Editar
                      </Button>
                    </div>
                    <CatalogProductImagesPreview images={images} />
                  </section>

                  <section className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold">Presentaciones</h3>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto p-0"
                        disabled={submitting}
                        onClick={() => goToStep(4)}
                      >
                        Editar
                      </Button>
                    </div>
                    {presentations.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {reviewVariants.length > 0
                          ? `Sin presentaciones en las ${reviewVariants.length} variantes.`
                          : "Sin presentaciones para el producto."}
                      </p>
                    ) : (
                      <ul className="space-y-2 text-sm">
                        {presentations.map((presentation) => (
                          <li
                            key={presentation.id}
                            className="rounded-lg border bg-background px-3 py-2"
                          >
                            <p className="font-medium break-words">
                              {presentation.variantKey === null
                                ? "Producto"
                                : (targetLabels.get(presentation.variantKey) ?? "Variante")}
                              {": "}
                              {catalogDraftPresentationLabel(presentation)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Se vende completo: {presentation.soldOnlyComplete ? "Sí" : "No"}
                            </p>
                            <p className="text-xs text-muted-foreground">Stock inicial: 0</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  continueDisabled={submitting}
                  continueLabel="Guardar producto"
                  onCancel={handleCancel}
                  onPrevious={() => goToStep(4)}
                  onContinue={handleSaveRequest}
                />
              </>
            ) : null}
          </div>
        </div>
      </section>
      <ConfirmModal
        open={confirmingExtras}
        title={`Guardar sin ${extraKind}`}
        description="Los datos locales de imágenes o presentaciones son solo una vista previa temporal y no se guardarán. Se guardarán el nombre y las variantes."
        submitting={submitting}
        onClose={() => {
          if (!submitting) {
            setConfirmingExtras(false);
          }
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="min-h-10"
              disabled={submitting}
              onClick={() => setConfirmingExtras(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="min-h-10"
              disabled={submitting}
              onClick={() => {
                setConfirmingExtras(false);
                void handleSave();
              }}
            >
              Guardar de todos modos
            </Button>
          </>
        }
      />
    </>
  );
}
