import { createFileRoute } from "@tanstack/react-router";
import { InventoryPresentationDetail } from "@/components/inventory-presentation-detail";
import { validateInventorySearch } from "@/lib/inventory-search";

export const Route = createFileRoute("/_manager/inventario/$presentationId")({
  validateSearch: validateInventorySearch,
  component: InventoryPresentationPage,
});

function InventoryPresentationPage() {
  const { presentationId } = Route.useParams();
  return <InventoryPresentationDetail key={presentationId} presentationId={presentationId} />;
}
