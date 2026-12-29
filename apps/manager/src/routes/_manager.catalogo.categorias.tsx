import { createFileRoute } from "@tanstack/react-router";
import { CatalogCategoryAdmin } from "@/components/catalog-category-admin";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/categorias")({
  head: () => pageTitle("Categorías"),
  component: CategoriesPage,
});

function CategoriesPage() {
  return (
    <CatalogQueryProvider>
      <CatalogCategoryAdmin />
    </CatalogQueryProvider>
  );
}
