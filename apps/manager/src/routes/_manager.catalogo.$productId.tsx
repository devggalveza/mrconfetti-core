import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductDetail } from "@/components/catalog-product-detail";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/$productId")({
  head: () => pageTitle("Detalle de producto"),
  component: CatalogProductPage,
});

function CatalogProductPage() {
  const { productId } = Route.useParams();
  return <CatalogProductDetail key={productId} productId={productId} />;
}
