import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function CatalogDenied({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      {message}
    </p>
  );
}

export function CatalogRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-4 text-sm text-destructive"
    >
      <p>{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

export function CatalogFormAlert({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </p>
  );
}

export const CATALOG_UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.";

export function CatalogUncertainResult() {
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <p>{CATALOG_UNCERTAIN_MESSAGE}</p>
      <Link to="/catalogo" activeOptions={{ exact: true }} className="font-medium underline underline-offset-4">
        Revisar el catálogo
      </Link>
    </div>
  );
}
