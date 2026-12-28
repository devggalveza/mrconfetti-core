import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import {
  createCatalogDraftStore,
  disposeCatalogDraftStore,
  type CatalogDraftStore,
  type CatalogDraftStoreApi,
} from "@/lib/catalog-draft-store";

const CatalogDraftStoreContext = createContext<CatalogDraftStoreApi | null>(null);

export function CatalogDraftStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createCatalogDraftStore);

  useEffect(() => () => disposeCatalogDraftStore(store), [store]);

  return (
    <CatalogDraftStoreContext.Provider value={store}>
      {children}
    </CatalogDraftStoreContext.Provider>
  );
}

export function useCatalogDraftStore<T>(selector: (state: CatalogDraftStore) => T): T {
  const store = useContext(CatalogDraftStoreContext);
  if (store === null) {
    throw new Error("CatalogDraftStoreProvider is required");
  }
  return useStore(store, selector);
}
