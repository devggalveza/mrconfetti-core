import { createFileRoute } from "@tanstack/react-router";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { TagEditPage } from "@/components/catalog-tag-admin-form";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/etiquetas_/$tagId")({
  head: () => pageTitle("Editar etiqueta"),
  component: EditTagPage,
});

function EditTagPage() {
  const { tagId } = Route.useParams();
  return (
    <CatalogQueryProvider key={tagId}>
      <TagEditPage tagId={tagId} />
    </CatalogQueryProvider>
  );
}
