import { createFileRoute } from "@tanstack/react-router";
import { InventoryPresentationDetail } from "@/components/inventory-presentation-detail";
import { validateInventorySearch } from "@/lib/inventory-search";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/inventario/$presentationId")({
  validateSearch: validateInventorySearch,
  head: () => pageTitle("Stock de presentación"),
  component: InventoryPresentationPage,
});

function InventoryPresentationPage() {
  const { presentationId } = Route.useParams();
  return <InventoryPresentationDetail key={presentationId} presentationId={presentationId} />;
}
