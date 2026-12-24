import { createFileRoute } from "@tanstack/react-router";
import { InventoryStockList } from "@/components/inventory-stock-list";

export const Route = createFileRoute("/_manager/inventario/")({
  component: InventoryPage,
});

function InventoryPage() {
  return <InventoryStockList />;
}
