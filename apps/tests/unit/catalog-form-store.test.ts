import { describe, expect, it } from "vitest";

import { createCatalogFormStore } from "../../../apps/manager/src/lib/catalog-form-store";

type PresentationFormFields = {
  packagingType: "closed_packaging" | "loose_units";
  units: string;
  soldOnlyComplete: boolean;
  error: string | null;
};

function createPresentationForm() {
  return createCatalogFormStore<PresentationFormFields>({
    packagingType: "closed_packaging",
    units: "10",
    soldOnlyComplete: false,
    error: null,
  });
}

describe("catalog form store", () => {
  it("isolates the form state of each mount", () => {
    const first = createPresentationForm();
    const second = createPresentationForm();

    first.getState().setField("units", "25");
    first.getState().setFields({ soldOnlyComplete: true, error: "Revisá las unidades." });

    expect(first.getState().units).toBe("25");
    expect(first.getState().soldOnlyComplete).toBe(true);
    expect(first.getState().error).toBe("Revisá las unidades.");

    expect(second.getState().units).toBe("10");
    expect(second.getState().soldOnlyComplete).toBe(false);
    expect(second.getState().error).toBeNull();

    second.getState().setField("units", "5");
    expect(first.getState().units).toBe("25");
    expect(second.getState().units).toBe("5");
  });

  it("resets every field to the initial values without touching another form", () => {
    const first = createPresentationForm();
    const second = createPresentationForm();

    second.getState().setField("units", "50");
    first.getState().setFields({
      packagingType: "loose_units",
      units: "1",
      soldOnlyComplete: true,
      error: "Error",
    });

    first.getState().reset();

    expect(first.getState()).toMatchObject({
      packagingType: "closed_packaging",
      units: "10",
      soldOnlyComplete: false,
      error: null,
    });
    expect(typeof first.getState().setField).toBe("function");
    expect(typeof first.getState().reset).toBe("function");
    expect(second.getState().units).toBe("50");
  });

  it("resets with overrides while restoring every other field", () => {
    const store = createPresentationForm();
    store.getState().setFields({
      packagingType: "loose_units",
      units: "3",
      soldOnlyComplete: true,
      error: "Error",
    });

    store.getState().reset({ units: "12" });

    expect(store.getState()).toMatchObject({
      packagingType: "closed_packaging",
      units: "12",
      soldOnlyComplete: false,
      error: null,
    });
  });
});
