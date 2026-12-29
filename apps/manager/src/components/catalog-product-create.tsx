import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { CatalogClassificationFields } from "@/components/catalog-classification-fields";
import { catalogCategoryLabel } from "@/components/catalog-category-select";
import { CatalogCreateActions } from "@/components/catalog-create-step-actions";
import { useCatalogDraftStore } from "@/components/catalog-draft-store-context";
import {
  CatalogDraftOptionsEditor,
  CatalogDraftVariantsTable,
} from "@/components/catalog-draft-options";
import {
  CatalogDraftPresentations,
  type CatalogDraftPresentationTarget,
} from "@/components/catalog-draft-presentations";
import {
  CatalogProductImages,
  CatalogProductImagesPreview,
} from "@/components/catalog-product-images";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogUncertainResult,
} from "@/components/catalog-states";
import { DataTable } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import { ConfirmModal } from "@/components/ui/modal";
import { Stepper } from "@/components/ui/stepper";
import {
  CATALOG_DUPLICATE_VARIANT_MESSAGE,
  CATALOG_NEUTRAL_CONFLICT_MESSAGE,
  CreateCatalogProductBodySchema,
  catalogAttributeConflictCopy,
  createCatalogProduct,
  type CreateCatalogProductBody,
} from "@/lib/catalog-api";
import { useClassification } from "@/lib/catalog-classification";
import { catalogDraftSelectors } from "@/lib/catalog-draft-store";
import {
  catalogDraftCreateProductBody,
  generateCatalogDraftVariants,
  type CatalogDraftGeneratedVariant,
} from "@/lib/catalog-draft-options";
import { catalogDraftPresentationLabel } from "@/lib/catalog-draft-presentations";
import { catalogMutationKeys } from "@/lib/catalog-queries";
import { API_BASE } from "@/lib/server-api";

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

export function CatalogProductCreate() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const step = useCatalogDraftStore(catalogDraftSelectors.step);
  const name = useCatalogDraftStore(catalogDraftSelectors.name);
  const categoryId = useCatalogDraftStore(catalogDraftSelectors.categoryId);
  const tagIds = useCatalogDraftStore(catalogDraftSelectors.tagIds);
  const optionsModel = useCatalogDraftStore(catalogDraftSelectors.optionsModel);
  const images = useCatalogDraftStore(catalogDraftSelectors.images);
  const presentations = useCatalogDraftStore(catalogDraftSelectors.presentations);
  const errors = useCatalogDraftStore(catalogDraftSelectors.errors);
  const uncertain = useCatalogDraftStore(catalogDraftSelectors.uncertain);
  const confirmingExtras = useCatalogDraftStore(catalogDraftSelectors.confirmingExtras);
  const setName = useCatalogDraftStore(catalogDraftSelectors.setName);
  const setCategoryId = useCatalogDraftStore(catalogDraftSelectors.setCategoryId);
  const setTagIds = useCatalogDraftStore(catalogDraftSelectors.setTagIds);
  const setStep = useCatalogDraftStore(catalogDraftSelectors.setStep);
  const goToStep = useCatalogDraftStore(catalogDraftSelectors.goToStep);
  const setErrors = useCatalogDraftStore(catalogDraftSelectors.setErrors);
  const clearErrors = useCatalogDraftStore(catalogDraftSelectors.clearErrors);
  const setOptionsModel = useCatalogDraftStore(catalogDraftSelectors.setOptionsModel);
  const excludeVariant = useCatalogDraftStore(catalogDraftSelectors.excludeVariant);
  const setImages = useCatalogDraftStore(catalogDraftSelectors.setImages);
  const addPresentation = useCatalogDraftStore(catalogDraftSelectors.addPresentation);
  const removePresentation = useCatalogDraftStore(catalogDraftSelectors.removePresentation);
  const setUncertain = useCatalogDraftStore(catalogDraftSelectors.setUncertain);
  const setConfirmingExtras = useCatalogDraftStore(catalogDraftSelectors.setConfirmingExtras);
  const submittingRef = useRef(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const stepDescriptionId = `stepper-${step}-description`;
  const classification = useClassification();

  const createProduct = useMutation({
    mutationKey: catalogMutationKeys.createProduct(),
    mutationFn: (body: CreateCatalogProductBody) => {
      if (!API_BASE) {
        return Promise.resolve({
          ok: false as const,
          failure: { kind: "unavailable" as const },
        });
      }
      return createCatalogProduct(API_BASE, body);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
    onSuccess: (result) => {
      if (result.ok) {
        void navigate({ to: "/catalogo/$productId", params: { productId: result.data.id } });
        return;
      }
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
    },
    onError: () => {
      setUncertain(true);
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });
  const submitting = createProduct.isPending;

  useEffect(() => {
    const heading = headerRef.current?.querySelector("h1");
    const description = heading?.parentElement?.parentElement?.querySelector("p");
    if (description) {
      description.id = stepDescriptionId;
    }
  }, [stepDescriptionId]);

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
    goToStep(2);
  }

  function handleSaveRequest() {
    if (submittingRef.current) {
      return;
    }
    if (images.length > 0 || presentations.length > 0) {
      clearErrors();
      setConfirmingExtras(true);
      return;
    }
    handleSave();
  }

  function handleSave() {
    if (submittingRef.current) {
      return;
    }
    setUncertain(false);
    clearErrors();
    const parsedName = CreateCatalogProductBodySchema.safeParse({ name });
    if (!parsedName.success) {
      setStep(1);
      setErrors({ name: "Ingresá un nombre para el producto." });
      return;
    }
    const bodyResult = catalogDraftCreateProductBody({
      name: parsedName.data.name,
      model: optionsModel,
      categoryId,
      tagIds,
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
    createProduct.mutate(parsedBody.data);
  }

  const stepMeta = STEPS[step - 1]!;
  const stepDescription =
    step === 4
      ? `Agregá las formas de venta de ${name} ahora o más tarde desde el catálogo.`
      : stepMeta.description;
  const presentationTargets: CatalogDraftPresentationTarget[] = generatedVariants.map(
    (variant) => ({
      key: variant.combinationKey,
      label: variant.selections.map((selection) => selection.value).join(" · "),
    }),
  );
  if (presentationTargets.length === 0) {
    presentationTargets.push({ key: null, label: "Producto" });
  }
  const reviewVariants = generatedVariants.map((variant) => ({
    key: variant.combinationKey,
    values: Object.fromEntries(
      variant.selections.map((selection) => [selection.optionId, selection.value]),
    ),
  }));
  const reviewColumns =
    optionsModel.options.length > 0
      ? optionsModel.options.map((option) => ({ label: option.name }))
      : [{ label: "Variante" }];
  const targetLabels = new Map(presentationTargets.map((target) => [target.key, target.label]));
  const selectedCategory =
    categoryId === null
      ? undefined
      : classification.categories.find((category) => category.id === categoryId);
  const selectedCategoryLabel =
    categoryId === null
      ? "Sin categoría"
      : selectedCategory === undefined
        ? "Categoría seleccionada"
        : catalogCategoryLabel(selectedCategory, classification.categories);
  const selectedTagNames = tagIds
    .map((id) => classification.tags.find((tag) => tag.id === id)?.name)
    .filter((tagName): tagName is string => tagName !== undefined);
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
        <div ref={headerRef}>
          <PageHeader
            title={stepMeta.heading}
            titleId="new-product-title"
            description={stepDescription}
            breadcrumb={breadcrumb}
          />
        </div>
        <div data-slot="product-form" className="space-y-8">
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
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Ej.: Globo metálico"
                      className={FIELD_INPUT_CLASS}
                    />
                    {errors.name ? (
                      <p id="product-name-error" role="alert" className="text-sm text-destructive">
                        {errors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="border-t pt-6">
                    <CatalogClassificationFields
                      idPrefix="create-product"
                      classification={classification}
                      categoryId={categoryId}
                      tagIds={tagIds}
                      disabled={submitting}
                      onCategoryChange={setCategoryId}
                      onTagIdsChange={setTagIds}
                    />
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
                  onChange={setOptionsModel}
                />
                <CatalogDraftVariantsTable
                  model={optionsModel}
                  variants={generatedVariants}
                  disabled={submitting}
                  onExclude={excludeVariant}
                />
                <CatalogCreateActions
                  status={saveMessage}
                  submitting={submitting}
                  continueDisabled={!generation.ok}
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
                  onAdd={addPresentation}
                  onRemove={removePresentation}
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
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Categoría</p>
                      <p className="text-sm font-medium break-words">{selectedCategoryLabel}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Etiquetas</p>
                      <p className="text-sm font-medium break-words">
                        {selectedTagNames.length > 0
                          ? selectedTagNames.join(", ")
                          : "Sin etiquetas"}
                      </p>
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
                            {optionsModel.options.map((option) => (
                              <td
                                key={option.id}
                                className="px-3 py-3.5 text-foreground"
                              >
                                {variant.values[option.id] ?? ""}
                              </td>
                            ))}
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
                handleSave();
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
