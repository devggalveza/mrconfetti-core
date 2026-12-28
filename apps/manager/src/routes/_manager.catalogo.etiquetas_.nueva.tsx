import { createFileRoute } from "@tanstack/react-router";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { TagCreatePage } from "@/components/catalog-tag-admin-form";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/etiquetas_/nueva")({
  head: () => pageTitle("Nueva etiqueta"),
  component: NewTagPage,
});

function NewTagPage() {
  return (
    <CatalogQueryProvider>
      <TagCreatePage />
    </CatalogQueryProvider>
  );
}
