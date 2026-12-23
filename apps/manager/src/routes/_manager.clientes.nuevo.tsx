import { createFileRoute } from "@tanstack/react-router";
import { CustomerCreate } from "@/components/customer-create";

export const Route = createFileRoute("/_manager/clientes/nuevo")({
  component: NewCustomerPage,
});

function NewCustomerPage() {
  return <CustomerCreate />;
}
