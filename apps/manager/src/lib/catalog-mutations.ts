import {
  addCatalogPresentation,
  addCatalogVariant,
  addCatalogVariantAttribute,
  archiveCatalogPresentation,
  archiveCatalogProduct,
  archiveCatalogVariant,
  deleteCatalogVariantAttribute,
  renameCatalogVariantAttribute,
  unarchiveCatalogPresentation,
  unarchiveCatalogProduct,
  unarchiveCatalogVariant,
  updateCatalogPresentation,
  updateCatalogPresentationPrices,
  updateCatalogProduct,
  updateCatalogVariant,
  type AddCatalogPresentationBody,
  type AddCatalogVariantAttributeBody,
  type AddCatalogVariantBody,
  type CatalogFailure,
  type CatalogPresentationResponse,
  type CatalogProductResponse,
  type CatalogResult,
  type CatalogVariantAttribute,
  type CatalogVariantResponse,
  type RenameCatalogVariantAttributeBody,
  type UpdateCatalogPresentationBody,
  type UpdateCatalogPresentationPricesBody,
  type UpdateCatalogProductBody,
  type UpdateCatalogVariantBody,
} from "./catalog-api";

export class CatalogMutationError extends Error {
  readonly failure: CatalogFailure;

  constructor(failure: CatalogFailure) {
    super(failure.kind);
    this.name = "CatalogMutationError";
    this.failure = failure;
  }
}

export function catalogMutationFailure(error: unknown): CatalogFailure {
  if (error instanceof CatalogMutationError) {
    return error.failure;
  }
  return { kind: "unavailable" };
}

export type CatalogMutationDescriptor<TData, TVariables> = {
  key: readonly unknown[];
  run: (base: string, variables: TVariables) => Promise<CatalogResult<TData>>;
};

function descriptor<TData, TVariables>(
  key: readonly unknown[],
  run: (base: string, variables: TVariables) => Promise<CatalogResult<TData>>,
): CatalogMutationDescriptor<TData, TVariables> {
  return { key, run };
}

export type CatalogArchiveTarget = "product" | "variant" | "presentation";

export type CatalogArchiveVariables = {
  target: CatalogArchiveTarget;
  archived: boolean;
  id: string;
};

export type CatalogArchiveResult =
  | CatalogProductResponse
  | CatalogVariantResponse
  | CatalogPresentationResponse;

export const catalogMutations = {
  updateProduct: descriptor<
    CatalogProductResponse,
    { productId: string; body: UpdateCatalogProductBody }
  >(["catalog", "mutation", "update-product"], (base, { productId, body }) =>
    updateCatalogProduct(base, productId, body),
  ),
  updateVariant: descriptor<
    CatalogVariantResponse,
    { variantId: string; body: UpdateCatalogVariantBody }
  >(["catalog", "mutation", "update-variant"], (base, { variantId, body }) =>
    updateCatalogVariant(base, variantId, body),
  ),
  updatePresentation: descriptor<
    CatalogPresentationResponse,
    { presentationId: string; body: UpdateCatalogPresentationBody }
  >(["catalog", "mutation", "update-presentation"], (base, { presentationId, body }) =>
    updateCatalogPresentation(base, presentationId, body),
  ),
  updatePresentationPrices: descriptor<
    CatalogPresentationResponse,
    { presentationId: string; body: UpdateCatalogPresentationPricesBody }
  >(["catalog", "mutation", "update-presentation-prices"], (base, { presentationId, body }) =>
    updateCatalogPresentationPrices(base, presentationId, body),
  ),
  archive: descriptor<CatalogArchiveResult, CatalogArchiveVariables>(
    ["catalog", "mutation", "archive"],
    (base, { target, archived, id }) => {
      if (target === "product") {
        return archived ? unarchiveCatalogProduct(base, id) : archiveCatalogProduct(base, id);
      }
      if (target === "variant") {
        return archived ? unarchiveCatalogVariant(base, id) : archiveCatalogVariant(base, id);
      }
      return archived
        ? unarchiveCatalogPresentation(base, id)
        : archiveCatalogPresentation(base, id);
    },
  ),
  addVariant: descriptor<CatalogVariantResponse, { productId: string; body: AddCatalogVariantBody }>(
    ["catalog", "mutation", "add-variant"],
    (base, { productId, body }) => addCatalogVariant(base, productId, body),
  ),
  addVariantAttribute: descriptor<
    CatalogVariantAttribute,
    { productId: string; body: AddCatalogVariantAttributeBody }
  >(["catalog", "mutation", "add-variant-attribute"], (base, { productId, body }) =>
    addCatalogVariantAttribute(base, productId, body),
  ),
  renameVariantAttribute: descriptor<
    CatalogVariantAttribute,
    { productId: string; attributeId: string; body: RenameCatalogVariantAttributeBody }
  >(
    ["catalog", "mutation", "rename-variant-attribute"],
    (base, { productId, attributeId, body }) =>
      renameCatalogVariantAttribute(base, productId, attributeId, body),
  ),
  deleteVariantAttribute: descriptor<
    CatalogVariantAttribute,
    { productId: string; attributeId: string }
  >(
    ["catalog", "mutation", "delete-variant-attribute"],
    (base, { productId, attributeId }) =>
      deleteCatalogVariantAttribute(base, productId, attributeId),
  ),
  addPresentation: descriptor<
    CatalogPresentationResponse,
    { variantId: string; body: AddCatalogPresentationBody }
  >(["catalog", "mutation", "add-presentation"], (base, { variantId, body }) =>
    addCatalogPresentation(base, variantId, body),
  ),
} as const;

export async function executeCatalogMutation<TData, TVariables>(
  base: string,
  mutation: CatalogMutationDescriptor<TData, TVariables>,
  variables: TVariables,
): Promise<TData> {
  if (!base) {
    throw new CatalogMutationError({ kind: "unavailable" });
  }
  const result = await mutation.run(base, variables);
  if (!result.ok) {
    throw new CatalogMutationError(result.failure);
  }
  return result.data;
}
