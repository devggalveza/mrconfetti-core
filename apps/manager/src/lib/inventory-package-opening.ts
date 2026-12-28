import type { CatalogProductResponse } from "./catalog-contracts";

export type OpeningCatalogState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "error" }
  | { phase: "ready"; product: CatalogProductResponse };

export type OpeningTarget = {
  id: string;
  packagingType: "loose_units";
  unitsPerPresentation: 1;
  soldOnlyComplete: boolean;
};

export function looseUnitTargets(
  product: CatalogProductResponse,
  variantId: string,
): OpeningTarget[] {
  if (product.archivedAt !== null) {
    return [];
  }
  const variant = product.variants.find(
    (item) => item.id === variantId && item.archivedAt === null,
  );
  if (!variant) {
    return [];
  }
  return variant.presentations
    .filter(
      (presentation) =>
        presentation.archivedAt === null &&
        presentation.packagingType === "loose_units" &&
        presentation.unitsPerPresentation === 1,
    )
    .map((presentation) => ({
      id: presentation.id,
      packagingType: "loose_units" as const,
      unitsPerPresentation: 1 as const,
      soldOnlyComplete: presentation.soldOnlyComplete,
    }));
}
