import { Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";

export function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-md space-y-4 text-center">
        <PageHeader
          align="center"
          title="Página no encontrada"
          description="Revisá la dirección o volvé al inicio de la aplicación."
          breadcrumb={[{ label: "Página no encontrada" }]}
        />
        <Link to="/" className="text-sm font-medium underline underline-offset-4">
          Volver al inicio
        </Link>
      </div>
    </main>
  );
}
