import { createFileRoute } from "@tanstack/react-router";
import { CategoryCreatePage } from "@/components/catalog-category-admin-form";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/categorias_/nueva")({
  head: () => pageTitle("Nueva categoría"),
  component: NewCategoryPage,
});

function NewCategoryPage() {
  return (
    <CatalogQueryProvider>
      <CategoryCreatePage />
    </CatalogQueryProvider>
  );
}
