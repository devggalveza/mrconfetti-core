import { createFileRoute } from "@tanstack/react-router";
import { ManagerAuthenticated } from "@/components/manager-authenticated";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <ManagerAuthenticated>
      <section aria-labelledby="manager-home-title" className="py-10">
        <PageHeader
          align="center"
          title="MrConfetti Manager"
          titleId="manager-home-title"
          description="Elegí una sección del menú para gestionar la tienda."
          breadcrumb={[{ label: "Inicio", to: "/" }]}
        />
      </section>
    </ManagerAuthenticated>
  );
}
