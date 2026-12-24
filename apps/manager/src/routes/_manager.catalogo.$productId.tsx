import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductDetail } from "@/components/catalog-product-detail";

export const Route = createFileRoute("/_manager/catalogo/$productId")({
  component: CatalogProductPage,
});

function CatalogProductPage() {
  const { productId } = Route.useParams();
  return <CatalogProductDetail key={productId} productId={productId} />;
}
