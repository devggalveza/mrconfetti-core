import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductCreate } from "@/components/catalog-product-create";

export const Route = createFileRoute("/_manager/catalogo/nuevo")({
  component: NewCatalogProductPage,
});

function NewCatalogProductPage() {
  return <CatalogProductCreate />;
}
