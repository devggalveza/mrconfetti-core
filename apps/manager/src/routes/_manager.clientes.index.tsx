import { createFileRoute } from "@tanstack/react-router";
import { CustomerList } from "@/components/customer-list";

export const Route = createFileRoute("/_manager/clientes/")({
  component: CustomersPage,
});

function CustomersPage() {
  return <CustomerList />;
}
