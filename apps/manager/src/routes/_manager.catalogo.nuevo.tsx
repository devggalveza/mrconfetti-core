import { createFileRoute } from "@tanstack/react-router";
import { CatalogDraftStoreProvider } from "@/components/catalog-draft-store-context";
import { CatalogProductCreate } from "@/components/catalog-product-create";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/nuevo")({
  head: () => pageTitle("Nuevo producto"),
  component: NewCatalogProductPage,
});

function NewCatalogProductPage() {
  return (
    <CatalogQueryProvider>
      <CatalogDraftStoreProvider>
        <CatalogProductCreate />
      </CatalogDraftStoreProvider>
    </CatalogQueryProvider>
  );
}
