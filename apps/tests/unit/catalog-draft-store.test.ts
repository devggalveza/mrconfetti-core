import { describe, expect, it } from "vitest";

import {
  addCatalogDraftOption,
  addCatalogDraftOptionValue,
  catalogDraftCreateProductBody,
  createCatalogDraftOptions,
  generateCatalogDraftVariants,
  type CatalogDraftOptionsChange,
  type CatalogDraftOptionsModel,
} from "../../../apps/manager/src/lib/catalog-draft-options";
import {
  catalogDraftSelectors,
  createCatalogDraftStore,
  disposeCatalogDraftStore,
} from "../../../apps/manager/src/lib/catalog-draft-store";

const changed = (result: CatalogDraftOptionsChange): CatalogDraftOptionsModel => {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error("Expected draft change to succeed");
  }
  return result.model;
};

const optionByName = (model: CatalogDraftOptionsModel, name: string) => {
  const option = model.options.find((entry) => entry.name === name);
  if (option === undefined) {
    throw new Error(`Missing option ${name}`);
  }
  return option;
};

const buildColorModel = (values: string[]): CatalogDraftOptionsModel => {
  let model = createCatalogDraftOptions();
  model = changed(addCatalogDraftOption(model, "Color"));
  for (const value of values) {
    model = changed(addCatalogDraftOptionValue(model, optionByName(model, "Color").id, value));
  }
  return model;
};

const variantKeysFor = (model: CatalogDraftOptionsModel): string[] => {
  const generation = generateCatalogDraftVariants(model);
  return generation.ok ? generation.variants.map((variant) => variant.combinationKey) : [];
};

const presentationInput = (variantKey: string | null, unitsPerPresentation = 10) => ({
  variantKey,
  packagingType: "closed_packaging" as const,
  unitsPerPresentation,
  soldOnlyComplete: false,
});

describe("catalog draft store", () => {
  it("isolates the draft state and sequences of each per-mount store", () => {
    const first = createCatalogDraftStore();
    const second = createCatalogDraftStore();

    first.getState().setName("Globo");
    first.getState().goToStep(3);
    first.getState().setOptionsModel(buildColorModel(["Rojo"]));
    first.getState().setImages([{ id: "image-1", name: "globo.png", url: "blob:globo" }]);
    first.getState().addPresentation(presentationInput(null));
    first.getState().setUncertain(true);

    expect(catalogDraftSelectors.name(first.getState())).toBe("Globo");
    expect(catalogDraftSelectors.step(first.getState())).toBe(3);
    expect(first.getState().presentations[0]?.id).toBe("draft-presentation-1");

    expect(catalogDraftSelectors.name(second.getState())).toBe("");
    expect(catalogDraftSelectors.step(second.getState())).toBe(1);
    expect(catalogDraftSelectors.optionsModel(second.getState()).options).toEqual([]);
    expect(catalogDraftSelectors.images(second.getState())).toEqual([]);
    expect(catalogDraftSelectors.presentations(second.getState())).toEqual([]);
    expect(catalogDraftSelectors.errors(second.getState())).toEqual({});
    expect(catalogDraftSelectors.uncertain(second.getState())).toBe(false);
    expect(catalogDraftSelectors.confirmingExtras(second.getState())).toBe(false);

    second.getState().setName("Otro");
    second.getState().addPresentation(presentationInput("variant-other", 5));

    expect(first.getState().name).toBe("Globo");
    expect(first.getState().presentations).toHaveLength(1);
    expect(second.getState().presentations[0]?.id).toBe("draft-presentation-1");
    expect(second.getState().presentations[0]?.unitsPerPresentation).toBe(5);

    first.getState().addPresentation(presentationInput("variant-first", 20));
    expect(first.getState().presentations.map((item) => item.id)).toEqual([
      "draft-presentation-1",
      "draft-presentation-2",
    ]);
    expect(second.getState().presentations.map((item) => item.id)).toEqual([
      "draft-presentation-1",
    ]);
  });

  it("resets every draft field to its initial state without touching another store", () => {
    const first = createCatalogDraftStore();
    const second = createCatalogDraftStore();

    second.getState().setName("Persistente");
    second.getState().addPresentation(presentationInput(null, 7));

    first.getState().setName("Temporal");
    first.getState().goToStep(4);
    first.getState().setOptionsModel(buildColorModel(["Rojo"]));
    first.getState().setImages([{ id: "image-1", name: "globo.png", url: "blob:globo" }]);
    first.getState().setErrors({ form: "Revisá las opciones del producto." });
    first.getState().setUncertain(true);
    first.getState().setConfirmingExtras(true);
    first.getState().addPresentation(presentationInput(null, 10));
    first.getState().addPresentation(presentationInput(null, 25));

    first.getState().reset();

    expect(catalogDraftSelectors.step(first.getState())).toBe(1);
    expect(catalogDraftSelectors.name(first.getState())).toBe("");
    expect(first.getState().optionsModel).toEqual(createCatalogDraftOptions());
    expect(first.getState().images).toEqual([]);
    expect(first.getState().presentations).toEqual([]);
    expect(first.getState().errors).toEqual({});
    expect(first.getState().uncertain).toBe(false);
    expect(first.getState().confirmingExtras).toBe(false);

    first.getState().addPresentation(presentationInput(null, 30));
    expect(first.getState().presentations[0]?.id).toBe("draft-presentation-1");

    expect(second.getState().name).toBe("Persistente");
    expect(second.getState().presentations.map((item) => item.id)).toEqual([
      "draft-presentation-1",
    ]);
    expect(second.getState().presentations[0]?.unitsPerPresentation).toBe(7);
  });

  it("reconciles local presentations when the draft options change", () => {
    const store = createCatalogDraftStore();
    const twoValues = buildColorModel(["Rojo", "Azul"]);
    const [redKey, blueKey] = variantKeysFor(twoValues);
    if (redKey === undefined || blueKey === undefined) {
      throw new Error("Expected two generated variants");
    }

    store.getState().setOptionsModel(twoValues);
    store.getState().addPresentation(presentationInput(null));
    store.getState().addPresentation(presentationInput(redKey));
    store.getState().addPresentation(presentationInput(blueKey));

    store.getState().setOptionsModel(buildColorModel(["Azul"]));

    expect(store.getState().presentations.map((item) => item.variantKey)).toEqual([blueKey]);

    const singleValue = buildColorModel(["Rojo"]);
    store.getState().setOptionsModel(singleValue);
    expect(store.getState().presentations).toEqual([]);
  });

  it("excludes generated variants, drops stale presentations and reports invalid exclusions", () => {
    const store = createCatalogDraftStore();
    const model = buildColorModel(["Rojo", "Azul"]);
    const generation = generateCatalogDraftVariants(model);
    if (!generation.ok) {
      throw new Error("Expected generated variants");
    }
    const [redVariant] = generation.variants;
    if (redVariant === undefined) {
      throw new Error("Expected first generated variant");
    }

    store.getState().setOptionsModel(model);
    store.getState().addPresentation(presentationInput(redVariant.combinationKey));

    const removed = store.getState().excludeVariant(redVariant);
    expect(removed).toBe(true);
    expect(variantKeysFor(store.getState().optionsModel)).toHaveLength(1);
    expect(store.getState().presentations).toEqual([]);

    const invalid = store.getState().excludeVariant({
      combinationKey: "missing",
      selections: [],
    });
    expect(invalid).toBe(false);
    expect(store.getState().errors).toEqual({ form: "Revisá las opciones del producto." });
  });

  it("keeps optional classification in draft state and create payloads", () => {
    const store = createCatalogDraftStore();

    expect(catalogDraftSelectors.categoryId(store.getState())).toBeNull();
    expect(catalogDraftSelectors.tagIds(store.getState())).toEqual([]);

    store.getState().setCategoryId("cat-1");
    store.getState().setTagIds(["tag-1", "tag-2"]);

    expect(catalogDraftSelectors.categoryId(store.getState())).toBe("cat-1");
    expect(catalogDraftSelectors.tagIds(store.getState())).toEqual(["tag-1", "tag-2"]);

    const result = catalogDraftCreateProductBody({
      name: "Globo",
      model: store.getState().optionsModel,
      categoryId: store.getState().categoryId,
      tagIds: store.getState().tagIds,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected draft payload");
    }
    expect(result.body).toEqual({
      name: "Globo",
      categoryId: "cat-1",
      tagIds: ["tag-1", "tag-2"],
    });

    store.getState().reset();
    expect(catalogDraftSelectors.categoryId(store.getState())).toBeNull();
    expect(catalogDraftSelectors.tagIds(store.getState())).toEqual([]);
  });

  it("clears only the matching error state while editing the draft", () => {
    const store = createCatalogDraftStore();

    store.getState().setErrors({ form: "No se pudo guardar" });
    store.getState().setName("Globo");
    expect(store.getState().errors).toEqual({ form: "No se pudo guardar" });

    store.getState().setErrors({ name: "Ingresá un nombre para el producto." });
    store.getState().setName("Globo metálico");
    expect(store.getState().errors).toEqual({});

    store.getState().setErrors({ form: "No se pudo guardar" });
    store.getState().goToStep(2);
    expect(store.getState().errors).toEqual({});
    expect(store.getState().step).toBe(2);
  });

  it("removes presentations by id and releases draft images when disposed", () => {
    const originalRevoke = URL.revokeObjectURL;
    const revoked: string[] = [];
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
    };
    try {
      const store = createCatalogDraftStore();
      store.getState().setName("Globo");
      store.getState().setImages([
        { id: "image-1", name: "globo.png", url: "blob:globo" },
        { id: "image-2", name: "confeti.png", url: "https://example.test/confeti.png" },
      ]);
      store.getState().addPresentation(presentationInput(null, 10));
      store.getState().addPresentation(presentationInput(null, 25));
      store.getState().removePresentation("draft-presentation-1");
      expect(store.getState().presentations.map((item) => item.id)).toEqual([
        "draft-presentation-2",
      ]);

      disposeCatalogDraftStore(store);

      expect(revoked).toEqual(["blob:globo"]);
      expect(store.getState().images).toEqual([]);
      expect(store.getState().name).toBe("");
      expect(store.getState().presentations).toEqual([]);
    } finally {
      URL.revokeObjectURL = originalRevoke;
    }
  });
});
