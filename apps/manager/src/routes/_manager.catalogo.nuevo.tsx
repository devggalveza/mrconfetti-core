import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductCreate } from "@/components/catalog-product-create";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/nuevo")({
  head: () => pageTitle("Nuevo producto"),
  component: NewCatalogProductPage,
});

function NewCatalogProductPage() {
  return <CatalogProductCreate />;
}
