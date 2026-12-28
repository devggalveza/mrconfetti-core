import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import {
  createCatalogFormStore,
  type CatalogFormState,
  type CatalogFormStore,
} from "@/lib/catalog-form-store";

export function useCatalogFormStore<TFields extends object>(
  createInitial: () => TFields,
  onDispose?: (state: CatalogFormState<TFields>) => void,
): CatalogFormStore<TFields> {
  const [store] = useState(() => createCatalogFormStore(createInitial()));
  const disposeRef = useRef(onDispose);
  disposeRef.current = onDispose;

  useEffect(
    () => () => {
      disposeRef.current?.(store.getState());
      store.getState().reset();
    },
    [store],
  );

  return store;
}

export function useCatalogFormValue<TFields extends object, T>(
  store: CatalogFormStore<TFields>,
  selector: (state: CatalogFormState<TFields>) => T,
): T {
  return useStore(store, selector);
}
