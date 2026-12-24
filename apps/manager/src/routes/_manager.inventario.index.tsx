import { createFileRoute } from "@tanstack/react-router";
import { InventoryStockList } from "@/components/inventory-stock-list";
import { retainInventorySearch, validateInventorySearch } from "@/lib/inventory-search";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/inventario/")({
  validateSearch: validateInventorySearch,
  search: { middlewares: [retainInventorySearch] },
  head: () => pageTitle("Inventario"),
  component: InventoryPage,
});

function InventoryPage() {
  return <InventoryStockList search={Route.useSearch()} />;
}
