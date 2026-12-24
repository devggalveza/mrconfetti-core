import { createFileRoute } from "@tanstack/react-router";
import { CustomerList } from "@/components/customer-list";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_manager/clientes/")({
  head: () => pageTitle("Clientes"),
  component: CustomersPage,
});

function CustomersPage() {
  return <CustomerList />;
}
