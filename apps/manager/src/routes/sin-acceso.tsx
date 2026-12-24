import { createFileRoute } from "@tanstack/react-router";
import { LogoutButton } from "@/components/logout-button";
import { PageHeader } from "@/components/page-header";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/sin-acceso")({
  head: () => pageTitle("Sin acceso"),
  component: NoAccessPage,
});

function NoAccessPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground sm:py-16">
      <section
        aria-labelledby="no-access-title"
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8"
      >
        <p className="text-sm font-medium text-muted-foreground">MrConfetti Manager</p>
        <PageHeader
          className="mt-2"
          title="Sin acceso"
          titleId="no-access-title"
          description="Tu cuenta no tiene acceso a esta aplicación. Si creés que es un error, contactá a Administración."
          breadcrumb={[{ label: "Sin acceso" }]}
        />
        <div className="mt-6">
          <LogoutButton />
        </div>
      </section>
    </main>
  );
}
