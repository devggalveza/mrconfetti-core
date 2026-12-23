import { createFileRoute } from "@tanstack/react-router";
import { ManagerAuthenticated } from "@/components/manager-authenticated";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <ManagerAuthenticated>
      <section aria-labelledby="manager-home-title" className="py-10 text-center">
        <h1 id="manager-home-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          MrConfetti Manager
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Elegí una sección del menú para gestionar la tienda.
        </p>
      </section>
    </ManagerAuthenticated>
  );
}
