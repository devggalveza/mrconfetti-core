import { createStore, type StoreApi } from "zustand/vanilla";
import { releaseCatalogDraftImages, type CatalogDraftImage } from "./catalog-draft-images";
import {
  createCatalogDraftOptions,
  excludeCatalogDraftVariant,
  generateCatalogDraftVariants,
  type CatalogDraftGeneratedVariant,
  type CatalogDraftOptionsModel,
} from "./catalog-draft-options";
import {
  reconcileCatalogDraftPresentations,
  type CatalogDraftPresentation,
  type CatalogDraftPresentationInput,
} from "./catalog-draft-presentations";

export type CatalogDraftStep = 1 | 2 | 3 | 4 | 5;

export type CatalogDraftFormErrors = {
  name?: string;
  form?: string;
};

export type CatalogDraftState = {
  step: CatalogDraftStep;
  name: string;
  categoryId: string | null;
  tagIds: string[];
  optionsModel: CatalogDraftOptionsModel;
  images: CatalogDraftImage[];
  presentations: CatalogDraftPresentation[];
  errors: CatalogDraftFormErrors;
  uncertain: boolean;
  confirmingExtras: boolean;
  nextPresentationSequence: number;
};

export type CatalogDraftActions = {
  setName: (name: string) => void;
  setCategoryId: (categoryId: string | null) => void;
  setTagIds: (tagIds: string[]) => void;
  setStep: (step: CatalogDraftStep) => void;
  goToStep: (step: CatalogDraftStep) => void;
  setErrors: (errors: CatalogDraftFormErrors) => void;
  clearErrors: () => void;
  setOptionsModel: (model: CatalogDraftOptionsModel) => void;
  excludeVariant: (variant: CatalogDraftGeneratedVariant) => boolean;
  setImages: (images: CatalogDraftImage[]) => void;
  addPresentation: (input: CatalogDraftPresentationInput) => void;
  removePresentation: (id: string) => void;
  setUncertain: (value: boolean) => void;
  setConfirmingExtras: (value: boolean) => void;
  reset: () => void;
};

export type CatalogDraftStore = CatalogDraftState & CatalogDraftActions;

export type CatalogDraftStoreApi = StoreApi<CatalogDraftStore>;

function createCatalogDraftState(): CatalogDraftState {
  return {
    step: 1,
    name: "",
    categoryId: null,
    tagIds: [],
    optionsModel: createCatalogDraftOptions(),
    images: [],
    presentations: [],
    errors: {},
    uncertain: false,
    confirmingExtras: false,
    nextPresentationSequence: 0,
  };
}

function draftVariantKeys(model: CatalogDraftOptionsModel): string[] {
  const generation = generateCatalogDraftVariants(model);
  return generation.ok ? generation.variants.map((variant) => variant.combinationKey) : [];
}

export function createCatalogDraftStore(): CatalogDraftStoreApi {
  return createStore<CatalogDraftStore>((set, get) => ({
    ...createCatalogDraftState(),
    setName: (name) =>
      set((state) => ({
        name,
        ...(state.errors.name !== undefined ? { errors: {} } : {}),
      })),
    setCategoryId: (categoryId) => set({ categoryId }),
    setTagIds: (tagIds) => set({ tagIds }),
    setStep: (step) => set({ step }),
    goToStep: (step) => set({ step, errors: {} }),
    setErrors: (errors) => set({ errors }),
    clearErrors: () => set({ errors: {} }),
    setOptionsModel: (model) =>
      set((state) => ({
        optionsModel: model,
        presentations: reconcileCatalogDraftPresentations(
          state.presentations,
          draftVariantKeys(model),
        ),
      })),
    excludeVariant: (variant) => {
      const result = excludeCatalogDraftVariant(get().optionsModel, variant);
      if (!result.ok) {
        set({ errors: { form: "Revisá las opciones del producto." } });
        return false;
      }
      get().setOptionsModel(result.model);
      return true;
    },
    setImages: (images) => set({ images }),
    addPresentation: (input) =>
      set((state) => {
        const nextSequence = state.nextPresentationSequence + 1;
        return {
          nextPresentationSequence: nextSequence,
          presentations: [
            ...state.presentations,
            { id: `draft-presentation-${nextSequence}`, ...input },
          ],
        };
      }),
    removePresentation: (id) =>
      set((state) => ({
        presentations: state.presentations.filter((presentation) => presentation.id !== id),
      })),
    setUncertain: (uncertain) => set({ uncertain }),
    setConfirmingExtras: (confirmingExtras) => set({ confirmingExtras }),
    reset: () => set(createCatalogDraftState()),
  }));
}

export function disposeCatalogDraftStore(store: CatalogDraftStoreApi): void {
  releaseCatalogDraftImages(store.getState().images);
  store.getState().reset();
}

export const catalogDraftSelectors = {
  step: (state: CatalogDraftStore): CatalogDraftStep => state.step,
  name: (state: CatalogDraftStore): string => state.name,
  categoryId: (state: CatalogDraftStore): string | null => state.categoryId,
  tagIds: (state: CatalogDraftStore): string[] => state.tagIds,
  optionsModel: (state: CatalogDraftStore): CatalogDraftOptionsModel => state.optionsModel,
  images: (state: CatalogDraftStore): CatalogDraftImage[] => state.images,
  presentations: (state: CatalogDraftStore): CatalogDraftPresentation[] => state.presentations,
  errors: (state: CatalogDraftStore): CatalogDraftFormErrors => state.errors,
  uncertain: (state: CatalogDraftStore): boolean => state.uncertain,
  confirmingExtras: (state: CatalogDraftStore): boolean => state.confirmingExtras,
  setName: (state: CatalogDraftStore): CatalogDraftActions["setName"] => state.setName,
  setCategoryId: (state: CatalogDraftStore): CatalogDraftActions["setCategoryId"] =>
    state.setCategoryId,
  setTagIds: (state: CatalogDraftStore): CatalogDraftActions["setTagIds"] => state.setTagIds,
  setStep: (state: CatalogDraftStore): CatalogDraftActions["setStep"] => state.setStep,
  goToStep: (state: CatalogDraftStore): CatalogDraftActions["goToStep"] => state.goToStep,
  setErrors: (state: CatalogDraftStore): CatalogDraftActions["setErrors"] => state.setErrors,
  clearErrors: (state: CatalogDraftStore): CatalogDraftActions["clearErrors"] => state.clearErrors,
  setOptionsModel: (state: CatalogDraftStore): CatalogDraftActions["setOptionsModel"] =>
    state.setOptionsModel,
  excludeVariant: (state: CatalogDraftStore): CatalogDraftActions["excludeVariant"] =>
    state.excludeVariant,
  setImages: (state: CatalogDraftStore): CatalogDraftActions["setImages"] => state.setImages,
  addPresentation: (state: CatalogDraftStore): CatalogDraftActions["addPresentation"] =>
    state.addPresentation,
  removePresentation: (state: CatalogDraftStore): CatalogDraftActions["removePresentation"] =>
    state.removePresentation,
  setUncertain: (state: CatalogDraftStore): CatalogDraftActions["setUncertain"] =>
    state.setUncertain,
  setConfirmingExtras: (state: CatalogDraftStore): CatalogDraftActions["setConfirmingExtras"] =>
    state.setConfirmingExtras,
  reset: (state: CatalogDraftStore): CatalogDraftActions["reset"] => state.reset,
};
