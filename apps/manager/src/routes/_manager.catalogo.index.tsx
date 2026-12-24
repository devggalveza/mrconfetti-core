import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductList } from "@/components/catalog-product-list";

export const Route = createFileRoute("/_manager/catalogo/")({
  component: CatalogPage,
});

function CatalogPage() {
  return <CatalogProductList />;
}
