import { createFileRoute } from "@tanstack/react-router";
import { InventoryStockList } from "@/components/inventory-stock-list";
import { retainInventorySearch, validateInventorySearch } from "@/lib/inventory-search";

export const Route = createFileRoute("/_manager/inventario/")({
  validateSearch: validateInventorySearch,
  search: { middlewares: [retainInventorySearch] },
  component: InventoryPage,
});

function InventoryPage() {
  return <InventoryStockList search={Route.useSearch()} />;
}
