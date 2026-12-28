import { createFileRoute } from "@tanstack/react-router";
import { CatalogProductList, type CatalogSearch } from "@/components/catalog-product-list";
import { CatalogQueryProvider } from "@/components/catalog-query-provider";
import { pageTitle } from "@/lib/page-title";

function readSearchId(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

export function validateCatalogSearch(search: Record<string, unknown>): CatalogSearch {
  const result: CatalogSearch = {};
  if ("categoryId" in search) {
    const categoryId = readSearchId(search.categoryId);
    if (categoryId !== undefined) {
      result.categoryId = categoryId;
    }
  }
  if ("tagId" in search) {
    const tagId = readSearchId(search.tagId);
    if (tagId !== undefined) {
      result.tagId = tagId;
    }
  }
  if (search.uncategorized === true || search.uncategorized === "true") {
    result.uncategorized = true;
  }
  return result;
}

export const Route = createFileRoute("/_manager/catalogo/")({
  validateSearch: validateCatalogSearch,
  head: () => pageTitle("Catálogo"),
  component: CatalogPage,
});

function CatalogPage() {
  const search = Route.useSearch();
  return (
    <CatalogQueryProvider>
      <CatalogProductList search={search} />
    </CatalogQueryProvider>
  );
}
