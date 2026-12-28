import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import {
  catalogMutations,
  executeCatalogMutation,
  type CatalogArchiveVariables,
  type CatalogArchiveResult,
  type CatalogMutationDescriptor,
  type CatalogMutationError,
} from "@/lib/catalog-mutations";
import { API_BASE } from "@/lib/server-api";

function useCatalogMutation<TData, TVariables>(
  mutation: CatalogMutationDescriptor<TData, TVariables>,
): UseMutationResult<TData, CatalogMutationError, TVariables> {
  return useMutation<TData, CatalogMutationError, TVariables>({
    mutationKey: mutation.key,
    mutationFn: (variables) => executeCatalogMutation(API_BASE ?? "", mutation, variables),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
}

export function useUpdateCatalogProduct() {
  return useCatalogMutation(catalogMutations.updateProduct);
}

export function useUpdateCatalogVariant() {
  return useCatalogMutation(catalogMutations.updateVariant);
}

export function useUpdateCatalogPresentation() {
  return useCatalogMutation(catalogMutations.updatePresentation);
}

export function useUpdateCatalogPresentationPrices() {
  return useCatalogMutation(catalogMutations.updatePresentationPrices);
}

export function useCatalogArchiveAction() {
  return useCatalogMutation<CatalogArchiveResult, CatalogArchiveVariables>(
    catalogMutations.archive,
  );
}

export function useAddCatalogVariant() {
  return useCatalogMutation(catalogMutations.addVariant);
}

export function useAddCatalogVariantAttribute() {
  return useCatalogMutation(catalogMutations.addVariantAttribute);
}

export function useRenameCatalogVariantAttribute() {
  return useCatalogMutation(catalogMutations.renameVariantAttribute);
}

export function useDeleteCatalogVariantAttribute() {
  return useCatalogMutation(catalogMutations.deleteVariantAttribute);
}

export function useAddCatalogPresentation() {
  return useCatalogMutation(catalogMutations.addPresentation);
}
