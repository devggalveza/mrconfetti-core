import { createFileRoute } from "@tanstack/react-router";
import { CustomerDetail } from "@/components/customer-detail";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/clientes/$customerId")({
  head: () => pageTitle("Detalle de cliente"),
  component: CustomerDetailPage,
});

function CustomerDetailPage() {
  const { customerId } = Route.useParams();
  return <CustomerDetail key={customerId} customerId={customerId} />;
}
