import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductList } from "@/components/catalog-product-list";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/catalogo/")({
  head: () => pageTitle("Catálogo"),
  component: CatalogPage,
});

function CatalogPage() {
  return <CatalogProductList />;
}
