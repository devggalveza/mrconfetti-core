import { Link } from "@tanstack/react-router";

export function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
      <div className="space-y-3 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Página no encontrada</h1>
        <Link to="/" className="text-sm font-medium underline underline-offset-4">
          Volver al inicio
        </Link>
      </div>
    </main>
  );
}
