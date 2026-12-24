import { createFileRoute } from "@tanstack/react-router";
import { CustomerCreate } from "@/components/customer-create";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/clientes/nuevo")({
  head: () => pageTitle("Nuevo cliente"),
  component: NewCustomerPage,
});

function NewCustomerPage() {
  return <CustomerCreate />;
}
