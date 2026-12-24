import { createFileRoute } from "@tanstack/react-router";
import { InventoryPresentationDetail } from "@/components/inventory-presentation-detail";

export const Route = createFileRoute("/_manager/inventario/$presentationId")({
  component: InventoryPresentationPage,
});

function InventoryPresentationPage() {
  const { presentationId } = Route.useParams();
  return <InventoryPresentationDetail key={presentationId} presentationId={presentationId} />;
}
