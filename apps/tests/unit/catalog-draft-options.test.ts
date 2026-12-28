import { describe, expect, it } from "vitest";
import { CreateCatalogProductBodySchema } from "@mrconfetti-core/api";

import {
  CATALOG_DRAFT_MAX_VARIANTS,
  addCatalogDraftOption,
  addCatalogDraftOptionValue,
  catalogDraftCombinationKey,
  catalogDraftCreateProductBody,
  catalogDraftVariantBody,
  clearCatalogDraftVariantExclusions,
  createCatalogDraftOptions,
  excludeCatalogDraftVariant,
  generateCatalogDraftVariants,
  removeCatalogDraftOption,
  removeCatalogDraftOptionValue,
  renameCatalogDraftOption,
  type CatalogDraftGeneratedVariant,
  type CatalogDraftOptionsChange,
  type CatalogDraftOptionsModel,
} from "../../../apps/manager/src/lib/catalog-draft-options";

const changed = (result: CatalogDraftOptionsChange): CatalogDraftOptionsModel => {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`Expected change but got ${result.error.code}`);
  return result.model;
};

const optionById = (model: CatalogDraftOptionsModel, optionId: string) => {
  const option = model.options.find((entry) => entry.id === optionId);
  if (option === undefined) throw new Error(`Missing option ${optionId}`);
  return option;
};

const optionByName = (model: CatalogDraftOptionsModel, name: string) => {
  const option = model.options.find((entry) => entry.name === name);
  if (option === undefined) throw new Error(`Missing option ${name}`);
  return option;
};

const variantByValues = (
  variants: readonly CatalogDraftGeneratedVariant[],
  values: readonly string[],
): CatalogDraftGeneratedVariant => {
  const variant = variants.find((entry) =>
    entry.selections.every((selection, index) => selection.value === values[index]),
  );
  if (variant === undefined) throw new Error(`Missing variant ${values.join("/")}`);
  return variant;
};

const buildColorSizeModel = (): CatalogDraftOptionsModel => {
  let model = createCatalogDraftOptions();
  model = changed(addCatalogDraftOption(model, " Color "));
  model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Color").id, " Violeta "));
  model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Color").id, "Blanco"));
  model = changed(addCatalogDraftOption(model, " Tamaño "));
  model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Tamaño").id, " 12 pulgadas "));
  model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Tamaño").id, "18 pulgadas"));
  return model;
};

describe("catalog draft options model", () => {
  it("keeps stable trimmed option and value ids while rejecting catalog-normalized duplicates", () => {
    let model = createCatalogDraftOptions();
    model = changed(addCatalogDraftOption(model, "  Color  "));
    model = changed(addCatalogDraftOption(model, " Diseño "));

    expect(model.options).toEqual([
      { id: "option-1", name: "Color", values: [] },
      { id: "option-2", name: "Diseño", values: [] },
    ]);
    expect(addCatalogDraftOption(model, " COLOR ")).toEqual({
      ok: false,
      error: { code: "duplicate-option-name", optionId: "option-1" },
    });
    expect(addCatalogDraftOption(model, "diseno")).toEqual({
      ok: false,
      error: { code: "duplicate-option-name", optionId: "option-2" },
    });

    model = changed(addCatalogDraftOptionValue(model, "option-1", " Rojo "));
    model = changed(addCatalogDraftOptionValue(model, "option-1", "rojo"));
    expect(optionById(model, "option-1").values).toEqual([
      { id: "value-1", value: "Rojo" },
      { id: "value-2", value: "rojo" },
    ]);
    expect(addCatalogDraftOptionValue(model, "option-1", "  Rojo  ")).toEqual({
      ok: false,
      error: { code: "duplicate-option-value", optionId: "option-1", valueId: "value-1" },
    });

    const values = optionById(model, "option-1").values;
    model = changed(renameCatalogDraftOption(model, "option-1", " Tono "));
    expect(optionById(model, "option-1")).toEqual({ id: "option-1", name: "Tono", values });
    expect(renameCatalogDraftOption(model, "option-1", " diseño ")).toEqual({
      ok: false,
      error: { code: "duplicate-option-name", optionId: "option-2" },
    });
    expect(renameCatalogDraftOption(model, "option-1", "   ")).toEqual({
      ok: false,
      error: { code: "empty-option-name" },
    });
    expect(addCatalogDraftOption(model, "   ")).toEqual({
      ok: false,
      error: { code: "empty-option-name" },
    });
    expect(addCatalogDraftOptionValue(model, "option-1", "   ")).toEqual({
      ok: false,
      error: { code: "empty-option-value" },
    });
    expect(addCatalogDraftOptionValue(model, "missing", "Rojo")).toEqual({
      ok: false,
      error: { code: "option-not-found", optionId: "missing" },
    });
    expect(removeCatalogDraftOptionValue(model, "option-1", "missing")).toEqual({
      ok: false,
      error: { code: "value-not-found", optionId: "option-1", valueId: "missing" },
    });
    expect(removeCatalogDraftOption(model, "missing")).toEqual({
      ok: false,
      error: { code: "option-not-found", optionId: "missing" },
    });
  });

  it("builds canonical combination keys from sorted option ids and trimmed values", () => {
    const first = catalogDraftCombinationKey([
      { optionId: "option-2", value: " 12 pulgadas " },
      { optionId: "option-1", value: " Violeta " },
    ]);
    const second = catalogDraftCombinationKey([
      { optionId: "option-1", value: "Violeta" },
      { optionId: "option-2", value: "12 pulgadas" },
    ]);

    expect(first).toBe(JSON.stringify([["option-1", "Violeta"], ["option-2", "12 pulgadas"]]));
    expect(second).toBe(first);
  });

  it("generates cartesian variants in option order and skips empty drafts", () => {
    expect(generateCatalogDraftVariants(createCatalogDraftOptions())).toEqual({
      ok: true,
      variants: [],
      combinationCount: 0,
    });

    let model = createCatalogDraftOptions();
    model = changed(addCatalogDraftOption(model, "Color"));
    model = changed(addCatalogDraftOptionValue(model, "option-1", "Violeta"));
    model = changed(addCatalogDraftOption(model, "Tamaño"));
    expect(generateCatalogDraftVariants(model)).toEqual({
      ok: true,
      variants: [],
      combinationCount: 0,
    });

    model = buildColorSizeModel();
    const generation = generateCatalogDraftVariants(model);
    expect(generation.ok).toBe(true);
    if (!generation.ok) throw new Error("Expected generation");
    expect(generation.combinationCount).toBe(4);
    expect(generation.variants.map((variant) => variant.selections.map((entry) => entry.value))).toEqual([
      ["Violeta", "12 pulgadas"],
      ["Violeta", "18 pulgadas"],
      ["Blanco", "12 pulgadas"],
      ["Blanco", "18 pulgadas"],
    ]);
    expect(generation.variants[0]?.combinationKey).toBe(
      JSON.stringify([["option-1", "Violeta"], ["option-2", "12 pulgadas"]]),
    );
    expect(generation.variants[0]?.selections.map((entry) => entry.optionName)).toEqual([
      "Color",
      "Tamaño",
    ]);
    expect(generation.variants[0]?.selections.map((entry) => entry.valueId)).toEqual([
      "value-1",
      "value-3",
    ]);
    expect(catalogDraftVariantBody(generation.variants[0] as CatalogDraftGeneratedVariant)).toEqual({
      attributes: [
        { attributeName: "Color", value: "Violeta" },
        { attributeName: "Tamaño", value: "12 pulgadas" },
      ],
    });
  });

  it("keeps exclusions stable across unrelated additions and missing values", () => {
    let model = buildColorSizeModel();
    const initial = generateCatalogDraftVariants(model);
    if (!initial.ok) throw new Error("Expected generation");
    const excluded = variantByValues(initial.variants, ["Violeta", "12 pulgadas"]);

    model = changed(excludeCatalogDraftVariant(model, excluded));
    expect(optionById(model, "option-1").id).toBe("option-1");
    expect(model.exclusions).toHaveLength(1);
    model = changed(excludeCatalogDraftVariant(model, excluded));
    expect(model.exclusions).toHaveLength(1);

    const afterExclusion = generateCatalogDraftVariants(model);
    if (!afterExclusion.ok) throw new Error("Expected generation");
    expect(afterExclusion.variants.map((variant) => variant.combinationKey)).not.toContain(
      excluded.combinationKey,
    );
    expect(afterExclusion.variants).toHaveLength(3);
    expect(
      excludeCatalogDraftVariant(model, {
        combinationKey: excluded.combinationKey,
        selections: [
          { optionId: "option-1", optionName: "Color", valueId: "missing", value: "Violeta" },
        ],
      }),
    ).toEqual({
      ok: false,
      error: { code: "variant-not-found", combinationKey: excluded.combinationKey },
    });
    const restored = clearCatalogDraftVariantExclusions(model);
    expect(model.exclusions).toHaveLength(1);
    const restoredGeneration = generateCatalogDraftVariants(restored);
    if (!restoredGeneration.ok) throw new Error("Expected generation");
    expect(restoredGeneration.variants).toHaveLength(4);

    model = changed(addCatalogDraftOptionValue(model, "option-1", "Verde"));
    const uninvolvedAddition = generateCatalogDraftVariants(model);
    if (!uninvolvedAddition.ok) throw new Error("Expected generation");
    expect(uninvolvedAddition.variants).toHaveLength(5);
    expect(uninvolvedAddition.variants.map((variant) => variant.selections.map((s) => s.value))).toContainEqual(
      ["Verde", "12 pulgadas"],
    );
    expect(uninvolvedAddition.variants.map((variant) => variant.selections.map((s) => s.value))).not.toContainEqual(
      ["Violeta", "12 pulgadas"],
    );

    model = changed(addCatalogDraftOption(model, "Material"));
    model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Material").id, "Látex"));
    const afterNewOption = generateCatalogDraftVariants(model);
    if (!afterNewOption.ok) throw new Error("Expected generation");
    expect(afterNewOption.combinationCount).toBe(6);
    expect(afterNewOption.variants).toHaveLength(5);
    expect(afterNewOption.variants.map((variant) => variant.selections.map((s) => s.value))).not.toContainEqual(
      ["Violeta", "12 pulgadas", "Látex"],
    );

    const violetaValue = optionById(model, "option-1").values.find((entry) => entry.value === "Violeta");
    if (violetaValue === undefined) throw new Error("Missing Violeta");
    model = changed(removeCatalogDraftOptionValue(model, "option-1", violetaValue.id));
    expect(model.exclusions).toEqual([]);
    const afterRemoval = generateCatalogDraftVariants(model);
    if (!afterRemoval.ok) throw new Error("Expected generation");
    expect(afterRemoval.variants).toHaveLength(4);
  });

  it("rejects runaway cartesian expansion before materializing variants", () => {
    let model = createCatalogDraftOptions();
    for (let index = 0; index < 10; index += 1) {
      model = changed(addCatalogDraftOption(model, `Opción ${index + 1}`));
      const optionId = optionByName(model, `Opción ${index + 1}`).id;
      model = changed(addCatalogDraftOptionValue(model, optionId, "A"));
      model = changed(addCatalogDraftOptionValue(model, optionId, "B"));
    }

    expect(CATALOG_DRAFT_MAX_VARIANTS).toBe(500);
    expect(generateCatalogDraftVariants(model)).toEqual({
      ok: false,
      error: { code: "combination-limit-exceeded", limit: 500 },
    });

    let small = createCatalogDraftOptions();
    small = changed(addCatalogDraftOption(small, "Uno"));
    small = changed(addCatalogDraftOptionValue(small, "option-1", "A"));
    small = changed(addCatalogDraftOptionValue(small, "option-1", "B"));
    small = changed(addCatalogDraftOption(small, "Dos"));
    small = changed(addCatalogDraftOptionValue(small, "option-2", "C"));
    small = changed(addCatalogDraftOptionValue(small, "option-2", "D"));
    const exactLimit = generateCatalogDraftVariants(small, { maxVariants: 4 });
    expect(exactLimit.ok).toBe(true);
    if (exactLimit.ok) expect(exactLimit.variants).toHaveLength(4);
    expect(generateCatalogDraftVariants(small, { maxVariants: 3 })).toEqual({
      ok: false,
      error: { code: "combination-limit-exceeded", limit: 3 },
    });

    const withEmptyOption = changed(addCatalogDraftOption(model, "Sin valores"));
    expect(generateCatalogDraftVariants(withEmptyOption)).toEqual({
      ok: true,
      variants: [],
      combinationCount: 0,
    });
  });

  it("maps options and generated variants to existing catalog creation contracts", () => {
    let model = buildColorSizeModel();
    const initial = generateCatalogDraftVariants(model);
    if (!initial.ok) throw new Error("Expected generation");
    model = changed(
      excludeCatalogDraftVariant(model, variantByValues(initial.variants, ["Violeta", "12 pulgadas"])),
    );

    const result = catalogDraftCreateProductBody({
      name: "  Globo  ",
      model,
      extraVariants: [{ attributes: [{ attributeName: "Color", value: "Mixto" }] }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected payload");
    expect(result.generatedVariants).toHaveLength(3);
    expect(result.body).toEqual({
      name: "Globo",
      variantAttributes: [{ name: "Color" }, { name: "Tamaño" }],
      variants: [
        {
          attributes: [
            { attributeName: "Color", value: "Violeta" },
            { attributeName: "Tamaño", value: "18 pulgadas" },
          ],
        },
        {
          attributes: [
            { attributeName: "Color", value: "Blanco" },
            { attributeName: "Tamaño", value: "12 pulgadas" },
          ],
        },
        {
          attributes: [
            { attributeName: "Color", value: "Blanco" },
            { attributeName: "Tamaño", value: "18 pulgadas" },
          ],
        },
        { attributes: [{ attributeName: "Color", value: "Mixto" }] },
      ],
    });
    expect(CreateCatalogProductBodySchema.parse(result.body)).toEqual(result.body);

    const empty = catalogDraftCreateProductBody({ name: "  Globo  ", model: createCatalogDraftOptions() });
    if (!empty.ok) throw new Error("Expected payload");
    expect(empty.body).toEqual({ name: "Globo" });
    expect("variantAttributes" in empty.body).toBe(false);
    expect("variants" in empty.body).toBe(false);

    let pending = createCatalogDraftOptions();
    pending = changed(addCatalogDraftOption(pending, "Color"));
    pending = changed(addCatalogDraftOptionValue(pending, "option-1", "Rojo"));
    pending = changed(addCatalogDraftOption(pending, "Tamaño"));
    const pendingPayload = catalogDraftCreateProductBody({ name: "Globo", model: pending });
    if (!pendingPayload.ok) throw new Error("Expected payload");
    expect(pendingPayload.body).toEqual({
      name: "Globo",
      variantAttributes: [{ name: "Color" }, { name: "Tamaño" }],
    });
    expect("variants" in pendingPayload.body).toBe(false);

    let large = createCatalogDraftOptions();
    large = changed(addCatalogDraftOption(large, "Uno"));
    large = changed(addCatalogDraftOptionValue(large, "option-1", "A"));
    large = changed(addCatalogDraftOptionValue(large, "option-1", "B"));
    large = changed(addCatalogDraftOption(large, "Dos"));
    large = changed(addCatalogDraftOptionValue(large, "option-2", "C"));
    large = changed(addCatalogDraftOptionValue(large, "option-2", "D"));
    expect(catalogDraftCreateProductBody({ name: "Globo", model: large, maxVariants: 2 })).toEqual({
      ok: false,
      error: { code: "combination-limit-exceeded", limit: 2 },
    });
  });
});
