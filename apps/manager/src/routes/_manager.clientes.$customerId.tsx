import { createFileRoute } from "@tanstack/react-router";
import { CustomerDetail } from "@/components/customer-detail";

export const Route = createFileRoute("/_manager/clientes/$customerId")({
  component: CustomerDetailPage,
});

function CustomerDetailPage() {
  const { customerId } = Route.useParams();
  return <CustomerDetail key={customerId} customerId={customerId} />;
}
