import {
  AddCatalogPresentationBodySchema,
  type CatalogPackagingType,
} from "./catalog-api";

export type CatalogDraftPresentation = {
  id: string;
  variantKey: string | null;
  packagingType: CatalogPackagingType;
  unitsPerPresentation: number;
  soldOnlyComplete: boolean;
};

export type CatalogDraftPresentationInput = Omit<CatalogDraftPresentation, "id">;

export const CATALOG_DRAFT_PRESENTATION_STOCK_NOTE =
  "Stock inicial: 0. Las entradas se registran en Inventario.";

export const CATALOG_DRAFT_PRESENTATION_UNITS_ERROR =
  "Ingresá una cantidad de unidades mayor a 0.";

export function catalogDraftPresentationLabel(
  presentation: Pick<CatalogDraftPresentation, "packagingType" | "unitsPerPresentation">,
): string {
  const packaging =
    presentation.packagingType === "closed_packaging" ? "Empaque cerrado" : "Unidades sueltas";
  return `${packaging} · ${presentation.unitsPerPresentation} unidades`;
}

export function parseCatalogDraftPresentationInput(
  packagingType: CatalogPackagingType,
  unitsText: string,
  soldOnlyComplete: boolean,
):
  | { ok: true; data: Pick<CatalogDraftPresentation, "packagingType" | "unitsPerPresentation" | "soldOnlyComplete"> }
  | { ok: false; message: string } {
  const trimmed = unitsText.trim();
  const unitsPerPresentation = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  const parsed = AddCatalogPresentationBodySchema.safeParse({
    packagingType,
    unitsPerPresentation,
    soldOnlyComplete,
  });
  if (!parsed.success) {
    return { ok: false, message: CATALOG_DRAFT_PRESENTATION_UNITS_ERROR };
  }
  return {
    ok: true,
    data: {
      packagingType: parsed.data.packagingType,
      unitsPerPresentation: parsed.data.unitsPerPresentation,
      soldOnlyComplete: parsed.data.soldOnlyComplete,
    },
  };
}

export function hasCatalogDraftPresentationConflict(
  presentations: readonly CatalogDraftPresentation[],
  variantKey: string | null,
  candidate: Pick<CatalogDraftPresentation, "packagingType" | "unitsPerPresentation" | "soldOnlyComplete">,
): boolean {
  return presentations.some(
    (presentation) =>
      presentation.variantKey === variantKey &&
      presentation.packagingType === candidate.packagingType &&
      presentation.unitsPerPresentation === candidate.unitsPerPresentation &&
      presentation.soldOnlyComplete === candidate.soldOnlyComplete,
  );
}

export function reconcileCatalogDraftPresentations(
  presentations: readonly CatalogDraftPresentation[],
  variantKeys: readonly string[],
): CatalogDraftPresentation[] {
  const hasVariants = variantKeys.length > 0;
  const allowed = new Set(variantKeys);
  const next = presentations.filter((presentation) =>
    presentation.variantKey === null ? !hasVariants : allowed.has(presentation.variantKey),
  );
  return next.length === presentations.length ? [...presentations] : next;
}
