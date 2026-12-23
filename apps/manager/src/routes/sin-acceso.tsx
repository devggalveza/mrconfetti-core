import { createFileRoute } from "@tanstack/react-router";
import { LogoutButton } from "@/components/logout-button";

export const Route = createFileRoute("/sin-acceso")({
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
        <h1 id="no-access-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Sin acceso
        </h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground">
          Tu cuenta no tiene acceso a esta aplicación. Si creés que es un error, contactá a Administración.
        </p>
        <div className="mt-6">
          <LogoutButton />
        </div>
      </section>
    </main>
  );
}
