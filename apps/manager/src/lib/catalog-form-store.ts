import { createStore, type StoreApi } from "zustand/vanilla";

export type CatalogFormState<TFields extends object> = TFields & {
  setField: <K extends keyof TFields>(key: K, value: TFields[K]) => void;
  setFields: (fields: Partial<TFields>) => void;
  reset: (fields?: Partial<TFields>) => void;
};

export type CatalogFormStore<TFields extends object> = StoreApi<CatalogFormState<TFields>>;

export function createCatalogFormStore<TFields extends object>(
  initial: TFields,
): CatalogFormStore<TFields> {
  const initialFields = { ...initial };
  return createStore<CatalogFormState<TFields>>((set) => ({
    ...initialFields,
    setField: (key, value) =>
      set({ [key]: value } as unknown as Partial<CatalogFormState<TFields>>),
    setFields: (fields) => set(fields as Partial<CatalogFormState<TFields>>),
    reset: (fields) =>
      set({ ...initialFields, ...fields } as Partial<CatalogFormState<TFields>>),
  }));
}
