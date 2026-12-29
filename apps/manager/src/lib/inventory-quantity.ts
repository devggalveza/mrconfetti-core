import { packagingTypeLabel, type InventoryPackagingType } from "./inventory-api";

type Packaging = {
  packagingType: InventoryPackagingType;
  unitsPerPresentation: number;
};

function word(quantity: number, singular: string, plural: string): string {
  return quantity === 1 ? singular : plural;
}

export function presentationCountText(quantity: number): string {
  return `${quantity} ${word(quantity, "presentación", "presentaciones")}`;
}

function unitsText(quantity: number): string {
  return `${quantity} ${word(quantity, "unidad", "unidades")}`;
}

export function packagingSummary({ packagingType, unitsPerPresentation }: Packaging): string {
  return `${packagingTypeLabel(packagingType)} · ${unitsText(unitsPerPresentation)}`;
}

export function looseUnitsText(quantity: number): string {
  return `${quantity} ${word(quantity, "unidad suelta", "unidades sueltas")}`;
}

export function openingEffectText(packages: number, source: Packaging): string {
  const packageUnit = quantityUnit(packages, source).unit;
  const units = packages * source.unitsPerPresentation;
  return `${packages} ${packageUnit} menos, ${looseUnitsText(units)} más`;
}

export function quantityUnit(
  quantity: number,
  { packagingType, unitsPerPresentation }: Packaging,
): { unit: string; detail: string | null } {
  if (packagingType === "closed_packaging") {
    return {
      unit: word(quantity, "paquete", "paquetes"),
      detail: `de ${unitsText(unitsPerPresentation)}`,
    };
  }
  if (unitsPerPresentation === 1) {
    return { unit: word(quantity, "unidad", "unidades"), detail: null };
  }
  return {
    unit: word(quantity, "presentación", "presentaciones"),
    detail: `de ${unitsText(unitsPerPresentation)}`,
  };
}
