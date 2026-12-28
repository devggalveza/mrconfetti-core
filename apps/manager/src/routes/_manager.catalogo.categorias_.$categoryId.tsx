import { createFileRoute } from "@tanstack/react-router";
import { CategoryEditPage } from "@/components/catalog-category-admin-form";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/categorias_/$categoryId")({
  head: () => pageTitle("Editar categoría"),
  component: EditCategoryPage,
});

function EditCategoryPage() {
  const { categoryId } = Route.useParams();
  return (
    <CatalogQueryProvider key={categoryId}>
      <CategoryEditPage categoryId={categoryId} />
    </CatalogQueryProvider>
  );
}
