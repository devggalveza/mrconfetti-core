import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductDetail } from "@/components/catalog-product-detail";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/$productId")({
  head: () => pageTitle("Detalle de producto"),
  component: CatalogProductPage,
});

function CatalogProductPage() {
  const { productId } = Route.useParams();
  return (
    <CatalogQueryProvider key={productId}>
      <CatalogProductDetail productId={productId} />
    </CatalogQueryProvider>
  );
}
