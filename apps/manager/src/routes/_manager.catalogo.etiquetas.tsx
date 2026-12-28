import { createFileRoute } from "@tanstack/react-router";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { CatalogTagAdmin } from "@/components/catalog-tag-admin";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/etiquetas")({
  head: () => pageTitle("Etiquetas"),
  component: TagsPage,
});

function TagsPage() {
  return (
    <CatalogQueryProvider>
      <CatalogTagAdmin />
    </CatalogQueryProvider>
  );
}
