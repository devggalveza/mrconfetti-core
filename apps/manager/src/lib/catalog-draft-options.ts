import type {
  CreateCatalogProductBody,
  CreateCatalogProductVariantBody,
} from "./catalog-contracts";

export const CATALOG_DRAFT_MAX_VARIANTS = 500;

export type CatalogDraftOptionValue = {
  id: string;
  value: string;
};

export type CatalogDraftOption = {
  id: string;
  name: string;
  values: CatalogDraftOptionValue[];
};

export type CatalogDraftVariantExclusion = {
  optionId: string;
  valueId: string;
};

export type CatalogDraftOptionsModel = {
  options: CatalogDraftOption[];
  exclusions: CatalogDraftVariantExclusion[][];
  nextOptionSequence: number;
  nextValueSequence: number;
};

export type CatalogDraftOptionsError =
  | { code: "empty-option-name" }
  | { code: "duplicate-option-name"; optionId: string }
  | { code: "option-not-found"; optionId: string }
  | { code: "empty-option-value" }
  | { code: "duplicate-option-value"; optionId: string; valueId: string }
  | { code: "value-not-found"; optionId: string; valueId: string }
  | { code: "variant-not-found"; combinationKey: string };

export type CatalogDraftOptionsChange =
  | { ok: true; model: CatalogDraftOptionsModel }
  | { ok: false; error: CatalogDraftOptionsError };

export type CatalogDraftCombinationEntry = {
  optionId: string;
  value: string;
};

export type CatalogDraftVariantSelection = {
  optionId: string;
  optionName: string;
  valueId: string;
  value: string;
};

export type CatalogDraftGeneratedVariant = {
  combinationKey: string;
  selections: CatalogDraftVariantSelection[];
};

export type CatalogDraftVariantsError = {
  code: "combination-limit-exceeded";
  limit: number;
};

export type CatalogDraftVariantGeneration =
  | {
      ok: true;
      variants: CatalogDraftGeneratedVariant[];
      combinationCount: number;
    }
  | { ok: false; error: CatalogDraftVariantsError };

export type CatalogDraftVariantGenerationOptions = {
  maxVariants?: number;
};

export type CatalogDraftCreateProductBodyInput = {
  name: string;
  model: CatalogDraftOptionsModel;
  categoryId?: string | null;
  tagIds?: string[];
  maxVariants?: number;
};

export type CatalogDraftCreateProductBodyResult =
  | {
      ok: true;
      body: CreateCatalogProductBody;
      generatedVariants: CatalogDraftGeneratedVariant[];
    }
  | { ok: false; error: CatalogDraftVariantsError };

function normalizeOptionName(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function compareText(first: string, second: string): number {
  if (first < second) return -1;
  if (first > second) return 1;
  return 0;
}

function exclusionKey(exclusions: readonly CatalogDraftVariantExclusion[]): string {
  return JSON.stringify(
    [...exclusions]
      .sort(
        (first, second) =>
          compareText(first.optionId, second.optionId) ||
          compareText(first.valueId, second.valueId),
      )
      .map((entry) => [entry.optionId, entry.valueId]),
  );
}

function findOption(
  model: CatalogDraftOptionsModel,
  optionId: string,
): CatalogDraftOption | undefined {
  return model.options.find((option) => option.id === optionId);
}

export function createCatalogDraftOptions(): CatalogDraftOptionsModel {
  return {
    options: [],
    exclusions: [],
    nextOptionSequence: 1,
    nextValueSequence: 1,
  };
}

export function addCatalogDraftOption(
  model: CatalogDraftOptionsModel,
  name: string,
): CatalogDraftOptionsChange {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: { code: "empty-option-name" } };
  }
  const normalized = normalizeOptionName(trimmed);
  const duplicate = model.options.find(
    (option) => normalizeOptionName(option.name) === normalized,
  );
  if (duplicate !== undefined) {
    return {
      ok: false,
      error: { code: "duplicate-option-name", optionId: duplicate.id },
    };
  }
  const option: CatalogDraftOption = {
    id: `option-${model.nextOptionSequence}`,
    name: trimmed,
    values: [],
  };
  return {
    ok: true,
    model: {
      ...model,
      options: [...model.options, option],
      nextOptionSequence: model.nextOptionSequence + 1,
    },
  };
}

export function renameCatalogDraftOption(
  model: CatalogDraftOptionsModel,
  optionId: string,
  name: string,
): CatalogDraftOptionsChange {
  if (findOption(model, optionId) === undefined) {
    return { ok: false, error: { code: "option-not-found", optionId } };
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: { code: "empty-option-name" } };
  }
  const normalized = normalizeOptionName(trimmed);
  const duplicate = model.options.find(
    (option) =>
      option.id !== optionId && normalizeOptionName(option.name) === normalized,
  );
  if (duplicate !== undefined) {
    return {
      ok: false,
      error: { code: "duplicate-option-name", optionId: duplicate.id },
    };
  }
  return {
    ok: true,
    model: {
      ...model,
      options: model.options.map((option) =>
        option.id === optionId ? { ...option, name: trimmed } : option,
      ),
    },
  };
}

export function removeCatalogDraftOption(
  model: CatalogDraftOptionsModel,
  optionId: string,
): CatalogDraftOptionsChange {
  if (findOption(model, optionId) === undefined) {
    return { ok: false, error: { code: "option-not-found", optionId } };
  }
  return {
    ok: true,
    model: {
      ...model,
      options: model.options.filter((option) => option.id !== optionId),
      exclusions: model.exclusions.filter((exclusion) =>
        exclusion.every((entry) => entry.optionId !== optionId),
      ),
    },
  };
}

export function addCatalogDraftOptionValue(
  model: CatalogDraftOptionsModel,
  optionId: string,
  value: string,
): CatalogDraftOptionsChange {
  const option = findOption(model, optionId);
  if (option === undefined) {
    return { ok: false, error: { code: "option-not-found", optionId } };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: { code: "empty-option-value" } };
  }
  const duplicate = option.values.find((entry) => entry.value === trimmed);
  if (duplicate !== undefined) {
    return {
      ok: false,
      error: {
        code: "duplicate-option-value",
        optionId,
        valueId: duplicate.id,
      },
    };
  }
  const nextValue: CatalogDraftOptionValue = {
    id: `value-${model.nextValueSequence}`,
    value: trimmed,
  };
  return {
    ok: true,
    model: {
      ...model,
      options: model.options.map((entry) =>
        entry.id === optionId
          ? { ...entry, values: [...entry.values, nextValue] }
          : entry,
      ),
      nextValueSequence: model.nextValueSequence + 1,
    },
  };
}

export function removeCatalogDraftOptionValue(
  model: CatalogDraftOptionsModel,
  optionId: string,
  valueId: string,
): CatalogDraftOptionsChange {
  const option = findOption(model, optionId);
  if (option === undefined) {
    return { ok: false, error: { code: "option-not-found", optionId } };
  }
  if (!option.values.some((entry) => entry.id === valueId)) {
    return {
      ok: false,
      error: { code: "value-not-found", optionId, valueId },
    };
  }
  return {
    ok: true,
    model: {
      ...model,
      options: model.options.map((entry) =>
        entry.id === optionId
          ? {
              ...entry,
              values: entry.values.filter((value) => value.id !== valueId),
            }
          : entry,
      ),
      exclusions: model.exclusions.filter((exclusion) =>
        exclusion.every(
          (entry) =>
            entry.optionId !== optionId || entry.valueId !== valueId,
        ),
      ),
    },
  };
}

export function catalogDraftCombinationKey(
  entries: readonly CatalogDraftCombinationEntry[],
): string {
  return JSON.stringify(
    [...entries]
      .sort((first, second) => compareText(first.optionId, second.optionId))
      .map((entry) => [entry.optionId, entry.value.trim()]),
  );
}

export function excludeCatalogDraftVariant(
  model: CatalogDraftOptionsModel,
  variant: CatalogDraftGeneratedVariant,
): CatalogDraftOptionsChange {
  if (variant.selections.length === 0) {
    return {
      ok: false,
      error: { code: "variant-not-found", combinationKey: variant.combinationKey },
    };
  }
  const selections: CatalogDraftVariantExclusion[] = [];
  for (const selection of variant.selections) {
    const option = findOption(model, selection.optionId);
    const value = option?.values.find((entry) => entry.id === selection.valueId);
    if (option === undefined || value === undefined) {
      return {
        ok: false,
        error: {
          code: "variant-not-found",
          combinationKey: variant.combinationKey,
        },
      };
    }
    selections.push({ optionId: option.id, valueId: value.id });
  }
  const key = exclusionKey(selections);
  if (model.exclusions.some((exclusion) => exclusionKey(exclusion) === key)) {
    return { ok: true, model };
  }
  return {
    ok: true,
    model: {
      ...model,
      exclusions: [...model.exclusions, selections],
    },
  };
}

export function clearCatalogDraftVariantExclusions(
  model: CatalogDraftOptionsModel,
): CatalogDraftOptionsModel {
  return { ...model, exclusions: [] };
}

function isExcluded(
  selections: readonly CatalogDraftVariantSelection[],
  exclusions: readonly (readonly CatalogDraftVariantExclusion[])[],
): boolean {
  return exclusions.some(
    (exclusion) =>
      exclusion.length > 0 &&
      exclusion.every((entry) =>
        selections.some(
          (selection) =>
            selection.optionId === entry.optionId &&
            selection.valueId === entry.valueId,
        ),
      ),
  );
}

export function generateCatalogDraftVariants(
  model: CatalogDraftOptionsModel,
  options: CatalogDraftVariantGenerationOptions = {},
): CatalogDraftVariantGeneration {
  const limit = options.maxVariants ?? CATALOG_DRAFT_MAX_VARIANTS;
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError("maxVariants must be a positive safe integer");
  }
  if (
    model.options.length === 0 ||
    model.options.some((option) => option.values.length === 0)
  ) {
    return { ok: true, variants: [], combinationCount: 0 };
  }
  let combinationCount = 1;
  for (const option of model.options) {
    if (combinationCount > Math.floor(limit / option.values.length)) {
      return {
        ok: false,
        error: { code: "combination-limit-exceeded", limit },
      };
    }
    combinationCount *= option.values.length;
  }
  const indices = model.options.map(() => 0);
  const variants: CatalogDraftGeneratedVariant[] = [];
  while (true) {
    const selections: CatalogDraftVariantSelection[] = [];
    for (const [optionIndex, option] of model.options.entries()) {
      const value = option.values[indices[optionIndex] ?? 0];
      if (value === undefined) {
        throw new Error("Missing draft option value");
      }
      selections.push({
        optionId: option.id,
        optionName: option.name,
        valueId: value.id,
        value: value.value,
      });
    }
    const combinationKey = catalogDraftCombinationKey(selections);
    if (!isExcluded(selections, model.exclusions)) {
      variants.push({ combinationKey, selections });
    }
    let boundary = model.options.length - 1;
    while (
      boundary >= 0 &&
      (indices[boundary] ?? 0) ===
        (model.options[boundary]?.values.length ?? 0) - 1
    ) {
      indices[boundary] = 0;
      boundary -= 1;
    }
    if (boundary < 0) break;
    indices[boundary] = (indices[boundary] ?? 0) + 1;
  }
  return { ok: true, variants, combinationCount };
}

export function catalogDraftVariantBody(
  variant: CatalogDraftGeneratedVariant,
): CreateCatalogProductVariantBody {
  const attributes = variant.selections.map((selection) => ({
    attributeName: selection.optionName,
    value: selection.value,
  }));
  return attributes.length > 0 ? { attributes } : {};
}

export function catalogDraftCreateProductBody(
  input: CatalogDraftCreateProductBodyInput,
): CatalogDraftCreateProductBodyResult {
  const generation = generateCatalogDraftVariants(
    input.model,
    input.maxVariants === undefined ? {} : { maxVariants: input.maxVariants },
  );
  if (!generation.ok) {
    return generation;
  }
  const variantBodies = generation.variants.map(catalogDraftVariantBody);
  const body: CreateCatalogProductBody = {
    name: input.name.trim(),
    ...(input.model.options.length > 0
      ? {
          variantAttributes: input.model.options.map((option) => ({
            name: option.name,
          })),
        }
      : {}),
    ...(variantBodies.length > 0 ? { variants: variantBodies } : {}),
    ...(input.categoryId !== undefined && input.categoryId !== null
      ? { categoryId: input.categoryId }
      : {}),
    ...(input.tagIds !== undefined && input.tagIds.length > 0
      ? { tagIds: input.tagIds }
      : {}),
  };
  return { ok: true, body, generatedVariants: generation.variants };
}
